# Feed rynkowy i stan rynku

> Wersja polska. Angielski odpowiednik 1:1: [../../en/bots/market-feed.md](../../en/bots/market-feed.md)

Flota widzi rynek przez strumień czterech zdarzeń aukcyjnych i okresową listę, a wynik trzyma w jednym współdzielonym stanie w pamięci, który czyta każdy agent. Ten rozdział opisuje kolejkę i konsumenta, to, jak wiadomość staje się zdarzeniem, deduplikację, `MarketState` z jego resynchronizacją i kolejkami zmian oraz `OutcomeLedger`, który zapisuje, jak ludziom poszło z flotą. Stronę publikującą feedu opisuje [messaging.md](../backend/messaging.md).

## Przegląd

| Plik | Rola |
|---|---|
| [`feed/consumer.py`](../../../Bots/src/auction_bots/feed/consumer.py) | `FeedConsumer`, deklaracja kolejki, pętla połączenia i `handle` |
| [`feed/events.py`](../../../Bots/src/auction_bots/feed/events.py) | cztery modele zdarzeń i `parse_event` |
| [`feed/dedupe.py`](../../../Bots/src/auction_bots/feed/dedupe.py) | `RecentIds`, okno widzianych id wiadomości |
| [`market/state.py`](../../../Bots/src/auction_bots/market/state.py) | `MarketState`, `AuctionView` i `MarketChange` |
| [`market/ledger.py`](../../../Bots/src/auction_bots/market/ledger.py) | `Outcome`, `outcome_of` i `OutcomeLedger` |

## Kolejka

Host ponownie publikuje cztery publiczne zdarzenia aukcyjne na exchange'u topic `auctionserver.market`, z nazwą typu zdarzenia jako kluczem routingu i id zdarzenia we właściwości AMQP `MessageId` ([`RabbitEventPublisher.cs`](../../../Backend/src/AuctionServer.Api/Infrastructure/Messaging/RabbitEventPublisher.cs), lista to `MarketEvents.Published`). Flota deklaruje exchange jako trwały oraz własną trwałą kolejkę, nazwaną przez prefiks `auctionserver.bots` z fingerprintem klucza doklejonym bezpośrednio, i wiąże kolejkę kluczem `#`.

| Ustawienie | Wartość | Skutek |
|---|---|---|
| `message_ttl_ms` | 120000 | broker odrzuca wiadomość, która czekała 2 minuty |
| `queue_expires_ms` | 900000 | broker usuwa kolejkę po 15 minutach bez konsumenta |
| `prefetch` | 50 | niepotwierdzone wiadomości dozwolone w locie |

`FeedConsumer.run` łączy się przez `aio_pika.connect_robust`, które samo łączy się ponownie po restarcie brokera. Pętla wokół niego to własny backoff floty dla połączenia, którego w ogóle nie da się nawiązać. Łapie `AMQPError` i `OSError`, loguje ostrzeżenie, śpi 1 sekundę i podwaja sen do 30 sekund, a udana deklaracja resetuje go do 1. Broker publikuje na hoście tylko swój port zarządzania, więc proces dociera do AMQP przez sieć Compose, zobacz [operations.md](operations.md).

## Od wiadomości do zdarzenia

[`FeedConsumer.handle`](../../../Bots/src/auction_bots/feed/consumer.py) bierze nazwę typu z właściwości AMQP `type` i wraca do klucza routingu, gdy jej brak. Potem stosuje trzy reguły.

1. `parse_event` zwraca `None` dla typu spoza czterech i dla ciała, które nie przechodzi walidacji, a wiadomość jest potwierdzana i odrzucana.
2. Kluczem deduplikacji jest `MessageId`, a gdy właściwości brak, id zdarzenia. `RecentIds.seen` jest prawdziwe, gdy id jest w oknie, i wiadomość jest potwierdzana bez ponownego zastosowania.
3. W przeciwnym razie zdarzenie trafia do `MarketState.apply` i wiadomość jest potwierdzana.

`RecentIds` to uporządkowany słownik 10 000 id. Powtórka przenosi id na koniec, a najstarsze id jest usuwane, gdy okno się przepełni. Ponieważ parsowanie idzie pierwsze, wiadomość, która nie przechodzi walidacji, nigdy nie trafia do okna.

Modele zdarzeń dziedziczą po `PascalModel`, który mapuje PascalCase JSON hosta na pola snake_case, zamraża instancję i ignoruje nieznane pola.

| Zdarzenie | Pola, które czyta flota |
|---|---|
| `AuctionActivatedEvent` | id aukcji, `seller_user_id`, `item_name`, `item_rarity`, `item_official_price`, `current_price`, `ends_on` |
| `BidPlacedEvent` | id aukcji, `new_winning_user_id`, `new_price` oraz opcjonalny poprzedni zwycięzca i cena |
| `AuctionFinishedEvent` | id aukcji, `seller_user_id` oraz `winner_user_id` i `final_price`, które są `None`, gdy nikt nie wygrał |
| `AuctionCancelledEvent` | id aukcji, id przedmiotu i `reason` |

Kształty zgadzają się z katalogiem w [messaging.md](../backend/messaging.md#katalog-zdarzeń).

## MarketState

`MarketState` trzyma jeden `AuctionView` na aukcję, ze sprzedawcą, liderem, ceną bieżącą i oficjalną, rzadkością, nazwą przedmiotu, `ends_on`, liczbą ludzkich ofert i czasem ostatniej potwierdzonej oferty. Jego metoda `apply` obsługuje każde zdarzenie.

| Zdarzenie | Skutek dla stanu |
|---|---|
| aktywowana | tworzy pełny widok bez lidera i powiadamia `activated` |
| oferta, widok znany | ignoruje ofertę, gdy `new_price` nie jest powyżej ceny bieżącej, w przeciwnym razie zapisuje cenę i lidera |
| oferta, widok nieznany | tworzy częściowy widok z ceną i liderem, bez sprzedawcy, ceny oficjalnej, rzadkości, nazwy i końca |
| zakończona | usuwa widok, zapisuje wynik, gdy wyniki są włączone, i powiadamia `finished` |
| anulowana | usuwa widok i powiadamia `cancelled` |

Dla przyjętej oferty stan dodaje 1 do `human_bids`, gdy nowy lider jest człowiekiem, ustawia `last_confirmed_at` ze swojego zegara i powiadamia `bid`. Agenci używają `human_bids` jako liczby razy, gdy człowiek objął prowadzenie, a `last_confirmed_at` do mierzenia opóźnienia sagi własnych ofert ([trading.md](trading.md)). Częściowy widok nie ma ceny oficjalnej, więc żaden agent nie licytuje na nim, dopóki resynchronizacja nie uzupełni brakujących pól.

## Resynchronizacja i czyszczenie

Co `resync_interval_s` (60 sekund) pętla resynchronizacji w `run` woła `resync`, które pobiera `GET /api/auctions?limit=100` przez klienta. Dla każdej aukcji z odpowiedzi tworzy widok, gdy go brak, albo uzupełnia istniejący. Uzupełnienie ustawia cenę oficjalną, sprzedawcę, rzadkość i nazwę tylko wtedy, gdy widokowi ich brakuje, zawsze zastępuje `ends_on`, więc przedłużenie aukcji przez anty-sniping zostaje podchwycone, a cenę i lidera zastępuje tylko wtedy, gdy cena z listy jest wyższa. Każda wylistowana aukcja daje jedną zmianę `resynced`.

Potem stan usuwa każdy widok, którego nie ma w odpowiedzi i którego `ends_on` jest znane i minęło więcej niż `prune_after_s` (120 sekund). Widok bez `ends_on` nigdy nie jest tak czyszczony i opuszcza stan przez zdarzenie zakończenia albo anulowania. Nieudana resynchronizacja jest logowana i pętla działa dalej. Pierwsza resynchronizacja biegnie przed startem agentów, a ledger zaczyna zapisywać dopiero po niej.

Każdy agent woła `subscribe()` i dostaje własną `asyncio.Queue` na 256 zmian. Zmiana niesie tylko id aukcji i jej rodzaj. Gdy kolejka jest pełna, stan usuwa najstarszą zmianę i dodaje nową, więc wolny agent traci stare zmiany i nigdy nie blokuje feedu. Ponieważ każda resynchronizacja daje jedną zmianę na wylistowaną aukcję, każdy agent rozważa każdą wylistowaną aukcję raz na minutę, co daje oferty i reakcje niezależne od zdarzenia.

## OutcomeLedger

Gdy aukcja się kończy, [`outcome_of`](../../../Bots/src/auction_bots/market/ledger.py) rozstrzyga, czy było to spotkanie floty z człowiekiem. Potrzebuje znanego widoku z ceną oficjalną, zwycięzcy i ceny końcowej. Sprzedawcę bierze z widoku, a gdy go tam brak, ze zdarzenia, i zwraca `None`, gdy zwycięzca i sprzedawca są obaj ludźmi albo obaj botami. W przeciwnym razie stroną jest `human_bought`, gdy zwycięzca jest człowiekiem, i `human_sold`, gdy człowiekiem jest sprzedawca.

Marża `Outcome` to to, ile człowiek zyskał względem ceny oficjalnej.

| Strona | Marża |
|---|---|
| `human_bought` | (cena oficjalna - cena końcowa) / cena oficjalna |
| `human_sold` | (cena końcowa - cena oficjalna) / cena oficjalna |
| `human_won_war` | (cena oficjalna - cena końcowa) / cena oficjalna |

Człowiek, który kupuje przedmiot o cenie oficjalnej 1000 za 850, ma marżę 0,15, czyli cel dyrektora ([director.md](director.md)). `OutcomeLedger` to ograniczona kolejka deque, `record` dopisuje, a `recent(n)` zwraca ostatnie `n` wyników. Watcher zapisuje trzecią stronę tą samą dataclass, a jej pole `auction_id` trzyma wtedy id magazynu ([warehouse-wars.md](warehouse-wars.md)).

## Powiązane dokumenty

- [README.md](README.md) - przegląd floty.
- [accounts-and-gateway.md](accounts-and-gateway.md) - rejestr za `is_human` i klient, który robi resynchronizację.
- [director.md](director.md) - jak ledger steruje gałką hojności.
- [../backend/messaging.md](../backend/messaging.md) - outbox i katalog zdarzeń za feedem.
- [../adr/013-rabbitmq-transport.md](../adr/013-rabbitmq-transport.md) - transport RabbitMQ.
