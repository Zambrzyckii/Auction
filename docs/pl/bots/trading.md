# Handel: persony, wycena i agent

> Wersja polska. Angielski odpowiednik 1:1: [../../en/bots/trading.md](../../en/bots/trading.md)

Każdy bot to persona plus `BotAgent`. Persona ustala, jak bot wycenia przedmioty i jak się zachowuje, agent zamienia zmiany rynku w żądania, a kilka czystych funkcji polityk podejmuje każdą decyzję. Ten rozdział opisuje sześć archetypów i cechy losowane per bot, wycenę, reakcję i tick agenta z jego bramkami, decyzję o ofercie reguła po regule oraz polityki wystawiania, mintowania i sklepu. Gałki, które czytają polityki, wyjaśnia [director.md](director.md).

## Przegląd

| Plik | Rola |
|---|---|
| [`fleet/persona.py`](../../../Bots/src/auction_bots/fleet/persona.py) | `Persona` i `sample_persona` |
| [`fleet/archetypes.py`](../../../Bots/src/auction_bots/fleet/archetypes.py) | `ArchetypeName` oraz pule imion, nazwisk, nazw przedmiotów i słów gustu |
| [`fleet/agent.py`](../../../Bots/src/auction_bots/fleet/agent.py) | `BotAgent`, `AuctionGate` i `OpenBid` |
| [`fleet/policies/bidding.py`](../../../Bots/src/auction_bots/fleet/policies/bidding.py) | `decide_bid`, `p_yield`, `BidAction` |
| [`fleet/policies/valuation.py`](../../../Bots/src/auction_bots/fleet/policies/valuation.py) | `value_of` |
| [`fleet/policies/listing.py`](../../../Bots/src/auction_bots/fleet/policies/listing.py) | `decide_listing` i jego stałe |
| [`fleet/policies/stock.py`](../../../Bots/src/auction_bots/fleet/policies/stock.py) | `pick_name` i zablokowane nazwy przedmiotów |

## Persony

`sample_persona` losuje jedną personę na indeks z generatora z ziarnem `seed + index`, więc ta sama konfiguracja daje tę samą flotę po każdym restarcie. Archetyp wybiera przez `rng.choices` ważone udziałami z `bots.toml`, a archetyp ustala mnożnik wyceny, bankroll, krok oferty i kilka przełączników.

| Archetyp | Udział | Mnożnik | Bankroll | Krok oferty | Cecha |
|---|---|---|---|---|---|
| Flipper | 0,30 | 0,55 do 0,95 | 2 000 do 20 000 | 3 do 8% | wycenia nisko, bez specjalnej reguły |
| Hawker | 0,25 | 0,5 do 0,8 | 1 000 do 5 000 | 2 do 5% | mintuje 2 do 6 przedmiotów na partię |
| Collector | 0,20 | 0,9 do 1,4 | 5 000 do 50 000 | 5 do 15% | płaci więcej za ulubione rzadkości i słowa gustu |
| Sniper | 0,15 | 0,7 do 1,1 | 2 000 do 30 000 | brak | `single_bid`, licytuje raz za swoją wartość |
| Whale | 0,05 | 1,2 do 2,0 | 50 000 do 300 000 | 10 do 40% | aktywność ustalona na 0,1 |
| Tourist | 0,05 | 0,4 do 0,8 | 300 do 2 000 | 1 do 5% | aktywność ustalona na 0,3 |

Cechy wspólne dla wszystkich archetypów pochodzą z tabeli `[persona]`, każda losowana równomiernie per bot.

| Cecha | Zakres | Do czego służy |
|---|---|---|
| `reaction_delay_s` | 2 do 25 sekund | jak długo reakcja śpi, zanim bot spojrzy na aukcję |
| `tick_s` | 20 do 90 sekund | przerwa między tickami |
| `activity` | 0,3 do 1,0 albo ustalona przez archetyp | szansa, że tick wykona swoją pracę |
| `yield_bias` | -0,1 do 0,2 | dodawane do szansy ustąpienia człowiekowi |
| `max_open_bids` | 1 do 4 | oferty, które bot może mieć naraz niepotwierdzone albo prowadzące |
| `max_listings` | 1 do 6 | żywe aukcje, które bot może posiadać |

Collector dostaje też jedną lub dwie ulubione rzadkości i zero do dwóch słów gustu z puli dziesięciu (`Tape`, `Chrome`, `Neon`, `Gold`, `Denim`, `Arcade`, `Cassette`, `Vintage`, `Glow`, `Disco`). Imię i nazwisko pochodzą z pul 60 imion i 40 nazwisk. Flota ma też pulę 160 nazw przedmiotów do mintowania.

## Wycena

`value_of` zwraca prywatną wartość przedmiotu dla bota. Bierze środek zakresu mnożnika archetypu, losuje wokół niego mnożnik log-normalny z sigmą 0,15 i mnoży przez niego cenę oficjalną. Dla każdej rzadkości poza Legendary ulubiona rzadkość dodaje 15%, a słowo gustu zawarte w nazwie przedmiotu dodaje 10%. Agent woła ją raz na aukcję i zapamiętuje wynik, więc bot wycenia jedną aukcję tak samo za każdym razem, gdy na nią patrzy. Parametr `knobs` funkcji `value_of` nie jest używany.

## Agent

`BotAgent.run` startuje dwie pętle. `dispatch` czyta kolejkę zmian rynku bota, zapomina aukcję przy zmianie `finished` albo `cancelled` i w przeciwnym razie startuje reakcję, chyba że dla tej aukcji już jedna śpi. Druga pętla czeka raz `first_tick_delay_s`, a potem woła `tick` co `tick_s`.

Reakcja śpi przez opóźnienie reakcji persony, a potem uruchamia `_consider`, które przechodzi przez te kroki.

1. Czyta aukcję z `MarketState` i kończy, gdy jej już nie ma.
2. Gdy bot ma niepotwierdzoną ofertę na aukcji i teraz prowadzi, oznacza ofertę jako potwierdzoną, mierzy opóźnienie sagi jako czas `last_confirmed_at` ze stanu minus czas wysłania oferty, zgłasza je dyrektorowi i zwalnia bramkę z cichą przerwą. Gdy bot jeszcze nie prowadzi, kończy i czeka.
3. Gdy bot miał potwierdzoną ofertę i już nie prowadzi, porzuca ofertę i odświeża portfel.
4. Kończy, gdy cena oficjalna jest nieznana albo gdy nowa aukcja przekroczyłaby `max_open_bids`, wliczając oferty w locie.
5. Bierze zapamiętaną wycenę albo ją liczy i woła `decide_bid` z portfelem.
6. Dla `BID` zajmuje aukcję w `AuctionGate` i bierze token z kubełka sag. Potem czyta stan jeszcze raz i decyduje po raz drugi, bo rynek się ruszył, gdy czekał, i wysyła ofertę tylko wtedy, gdy odpowiedź nadal brzmi `BID`.
7. Odrzucona oferta zwalnia bramkę i loguje ostrzeżenie, wysłana oferta zwiększa `bids_placed` i jest zapisywana jako otwarta oferta.

`AuctionGate` to jeden obiekt współdzielony przez całą flotę. Pozwala na jedno żądanie na aukcję naraz, a po potwierdzonej ofercie trzyma aukcję cichą przez `BID_GAP_S`, 8 sekund, co omija konflikt hosta dla oferty, która przychodzi, gdy przetwarzana jest inna. Otwarta oferta, która pozostaje niepotwierdzona przez `OPEN_BID_TTL_S`, 70 sekund, jest porzucana na początku następnego ticka, nawet gdy tick potem pomija swoją pracę. Potwierdzona oferta jest porzucana, gdy aukcja opuszcza stan.

Tick po tym wygaszeniu rusza tylko wtedy, gdy losowanie nie jest powyżej `activity` persony. Potem odświeża portfel, doładowuje go i wystawia ponownie.

| Krok | Reguła |
|---|---|
| doładowanie | gdy dostępne środki są poniżej `topup_fraction` (0,3) bankrollu, a ostatnie doładowanie jest starsze niż `topup_interval_s` (300 sekund), bot woła `POST /api/wallets/funds` o brakującą kwotę, a suma jest liczona w `topups_total` |
| limit wystawień | `listing_rate * tick_s / 60 / fleet.size`, część całkowita pewna, a ułamek rozstrzygany losowaniem, więc realne tempo floty to gałka przeskalowana średnią aktywnością i udziałem skonfigurowanego rozmiaru, który jest zalogowany |
| wystawianie | ładuje aukcje i inwentarz bota, uzgadnia śledzone wystawienia, woła `decide_listing` i wysyła minty, wystawienia i sprzedaże do sklepu |

Wystawienia i sprzedaże idą przez kubełek sag, minty nie. Wystawienie utworzone przez agenta jest śledzone, dopóki odpowiedź `GET /api/auctions/mine` nie przestanie pokazywać go jako `Pending` albo `Active`. Gdy przedmiot jest wtedy nadal dostępny, porażka jest liczona, a cena startowa zapamiętywana, w przeciwnym razie zapis jest czyszczony.

## Decyzja o ofercie

Diagram pokazuje `decide_bid` w kolejności, w jakiej działają reguły, a pierwsza pasująca zwraca wynik.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-trading-01-bid-decision.dark.svg">
  <img alt="Diagram decyzji o ofercie" src="../../diagrams/bots-trading-01-bid-decision.svg">
</picture>

1. Gdy cena oficjalna nie jest znana, odpowiedzią jest `WAIT`.
2. Gdy bot jest sprzedawcą albo liderem, odpowiedzią jest `WAIT`.
3. Wartość to wycena pomnożona przez `sell_bonus`, gdy sprzedawca jest człowiekiem. Aukcja jest w oknie końcowym, gdy jej koniec jest nieznany albo zostało 40 sekund lub mniej, a `human_leader` mówi, czy lider jest człowiekiem.
4. Ludzki lider w oknie końcowym daje `YIELD`.
5. Ludzki lider daje `YIELD`, gdy losowanie wypada poniżej `p_yield`, czyli `yield_base + 0.3 * (human_bids - 1) + yield_bias` obciętego do 0 do 1.
6. Sniper poza oknem końcowym daje `WAIT`.
7. Oferta to wartość dla snipera, a w przeciwnym razie cena bieżąca plus krok z zakresu persony, co najmniej 1.
8. Dolna granica otwarcia obowiązuje, gdy sprzedawcą jest człowiek, nikt albo człowiek prowadzi, a cena nie jest powyżej ceny oficjalnej. Gdy portfel jest poniżej większej z ceny oficjalnej i ceny bieżącej plus 1, odpowiedzią jest `WAIT`, a w przeciwnym razie oferta i wartość rosną do tej granicy.
9. Pułap zaczyna jako wartość. Spada do `floor(official * buy_cap) - 1`, gdy człowiek prowadzi poza dolną granicą otwarcia albo gdy sprzedawca nie jest człowiekiem.
10. Kwota to najmniejsza z oferty, pułapu i dostępnego portfela. Gdy jest poniżej ceny bieżącej plus 1, odpowiedzią jest `WAIT`, a w przeciwnym razie `BID` z tą kwotą.

Kod liczy pułap jako `int(round(float(official) * buy_cap, 6))`, co obcina, więc pułap jest ściśle poniżej `buy_cap` razy cena oficjalna. Przy startowej hojności 0,3 `buy_cap` wynosi 0,815. Dla człowieka wynikają z tego trzy rzeczy. Pierwsza oferta bota na ludzkim wystawieniu o cenie oficjalnej lub niższej wynosi co najmniej cenę oficjalną, niezależnie od własnej wartości bota, więc sprzedawca dostaje co najmniej tę cenę, gdy jakikolwiek bot licytuje. Poza tą dolną granicą otwarcia bot nigdy nie przebija ludzkiego lidera ponad pułap i nigdy nie przebija ludzkiego lidera w ostatnich 40 sekundach. Wystawienie floty, którego sprzedawcą jest bot, jest zawsze pod pułapem.

## Wystawianie, mintowanie i sklep

`decide_listing` działa raz na tick aktywnego bota. Jego stałe leżą na górze [`listing.py`](../../../Bots/src/auction_bots/fleet/policies/listing.py).

| Stała | Wartość | Znaczenie |
|---|---|---|
| `HOLDINGS_LIMIT` | 20 | najwięcej przedmiotów, które bot trzyma |
| `SHOP_AFTER_FAILURES` | 2 | nieudane wystawienia, po których przedmiot idzie do sklepu |
| `START_PRICE_RANGE` | 0,3 do 0,8 | cena startowa jako część ceny oficjalnej |
| `DURATION_MINUTES` | 2 do 15 | długość aukcji |
| `RARITY_WEIGHTS` | 60, 30, 9, 1 | udziały Common, Rare, Epic i Legendary w mincie |

Funkcja działa w tej kolejności. Przedmioty z dwoma nieudanymi wystawieniami idą do sklepu, a przedmioty ponad limit zasobów idą do sklepu jako nadwyżka. Liczba nowych wystawień to najmniejsza z limitu, miejsca zostawionego pod `max_listings` i liczby kandydatów. Kandydat, który raz zawiódł, jest wystawiany ponownie za 0,8 ostatniej ceny startowej, a każdy inny za cenę oficjalną razy losowanie z zakresu startowego, na losowy czas. Bot mintuje tylko wtedy, gdy nie ma kandydata i ma mniej niż 20 przedmiotów, partię o rozmiarze `list_batch` archetypu z rzadkościami losowanymi według wag. Inwentarz jest czytany przed mintem, więc wymintowany przedmiot jest wystawiany w późniejszym ticku.

`pick_name` wybiera nazwę minta. Dwadzieścia ze 160 nazw przedmiotów jest zablokowanych do jednej rzadkości w `ITEM_LOCKS`, 8 Legendary, 6 Epic i 6 Common, a pozostałe 140 jest otwartych. `LOCK_SHARE` daje szansę wylosowania zablokowanej nazwy mintowanej rzadkości, 0,5 dla Epic i Legendary, 0,1 dla Common i 0,0 dla Rare, a w przeciwnym razie nazwa pochodzi z otwartych. Zablokowana nazwa jest więc mintowana tylko w swojej rzadkości.

## Powiązane dokumenty

- [README.md](README.md) - przegląd floty.
- [market-feed.md](market-feed.md) - stan i zmiany, na które reaguje agent.
- [accounts-and-gateway.md](accounts-and-gateway.md) - klient, kubełek sag i ponowne logowanie.
- [director.md](director.md) - gałki `buy_cap`, `sell_bonus`, `yield_base` i `listing_rate`.
- [warehouse-wars.md](warehouse-wars.md) - drugie miejsce, gdzie używane są `p_yield` i `buy_cap`.
- [../backend/auctions.md](../backend/auctions.md) - moduł, którego aukcjami handlują boty.
