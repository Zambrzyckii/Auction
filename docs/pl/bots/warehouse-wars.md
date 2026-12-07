# Wojny magazynowe: watcher

> Wersja polska. Angielski odpowiednik 1:1: [../../en/bots/warehouse-wars.md](../../en/bots/warehouse-wars.md)

Jeden obiekt, `WarehouseWatcher`, gra wojny magazynowe za całą flotę. Dba o to, żeby człowiek, który otwiera lobby, nie był sam, podbija przeciw człowiekowi tylko do pułapu, który go chroni, i zgłasza wojny, które człowiek wygrał. Ten rozdział opisuje pętlę pollingu z diagramem, stan trzymany per wojna, reguły dopełniania lobby i podbijania, odkodowanie ukrytej wartości z widełek estymaty oraz wynik wojny. Samą wojnę, z jej lobby, wpisowym i oknem podbić, opisuje [warehouses.md](../backend/warehouses.md).

## Przegląd

| Plik | Rola |
|---|---|
| [`warehouses/watcher.py`](../../../Bots/src/auction_bots/warehouses/watcher.py) | `WarehouseWatcher`, `WarState` i stałe `MIN_PLAYERS` oraz `ESTIMATE_VARIANTS` |
| [`fleet/policies/warehouse.py`](../../../Bots/src/auction_bots/fleet/policies/warehouse.py) | czyste funkcje `decide_join`, `decide_raise`, `human_cap` i `decode_true_value` |

## Śledzenie wojen

Diagram śledzi jeden przebieg watchera przez listę wojen, dopełnianie lobby, odwiedziny każdej wojny i rozliczenie.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-warehouse-wars-01-war-tracking.dark.svg">
  <img alt="Diagram sekwencji śledzenia wojen magazynowych" src="../../diagrams/bots-warehouse-wars-01-war-tracking.svg">
</picture>

1. `run` budzi się co `detail_poll_s` (1 sekunda) i znów polluje listę, gdy od ostatniego wywołania listy minęło `list_poll_s` (3 sekundy).
2. Wywołanie listy używa tokena koordynatora, czyli sesji o najniższym indeksie, i prosi o do 100 wojen. Wojna z większą liczbą graczy niż znani watcherowi członkowie floty ma w sobie człowieka, co ustawia `humans_seen`.
3. Dla każdej wojny ze statusem `Open` watcher przechodzi po botach, których nie ma w wojnie i które nie są odrzucone. Czysta funkcja `decide_join` dostaje podsumowanie, portfel i gałki, a bot, który dołącza, woła `join_warehouse` swoim tokenem. Wojna bez ludzi przestaje się dopełniać przy 3 graczach, a 409 przy dołączeniu wpisuje bota na listę odrzuconych tej wojny.
4. Dla każdej wojny, która ma członków floty i nie jest rozliczona, watcher pobiera szczegóły tokenem pierwszego członka. Zmiana ceny, której flota nie spowodowała, liczy się jako ludzkie podbicie i ustawia `human_leads`.
5. Gdy status to `Bidding`, `human_cap` i `decide_raise` wybierają krok dla losowego członka, który nie był ostatnim podbijającym, a wybrany członek woła `raise_warehouse`. Podbicia nie przechodzą przez kubełek sag, a `human_leads` jest po jednym czyszczone.
6. Gdy status to `Settled` i prowadził człowiek, watcher pyta każdego członka, czy prowadzi. Gdy żaden nie prowadzi, zapisuje wynik `human_won_war` z sumą cen manifestu jako ceną oficjalną. Wojna jest potem oznaczona jako rozliczona i nie jest już odwiedzana, a wojna `Cancelled` jest oznaczana tak samo, bez zapisywania wyniku.

Diagram pomija trzy szczegóły, które mają znaczenie dla reguł poniżej. Flaga `third_bot` jest losowana raz na wojnę, a liczba innych wojen samych botów jest przekazywana do `decide_join` jako `bot_only_wars`. Cel `bot_war_target` jest losowany raz na wojnę przy pierwszych odwiedzinach w statusie `Bidding`. Host listuje tylko wojny `Open` albo `Bidding`, więc wojna dociera w tej pętli do `Settled` wyłącznie przez swoje szczegóły.

## Stan per wojna

`WarState` powstaje przy pierwszym pojawieniu się wojny na liście, a watcher trzyma go w słowniku, którego nic nie czyści.

| Pole | Znaczenie |
|---|---|
| `members` | id użytkowników floty, którzy dołączyli |
| `rejected` | id użytkowników floty, których dołączenie dało 409 |
| `humans_seen` | człowiek jest albo był w lobby, nigdy nie jest zerowane |
| `human_raises` | zmiany ceny liczone jako ludzkie podbicia |
| `human_leads` | ostatnia zmiana ceny była ludzkim podbiciem |
| `last_price` | cena, której watcher oczekuje, żeby odróżnić własne podbicia od cudzych |
| `last_own_raiser` | członek, który podbił ostatni |
| `bot_war_target` | cena, przy której flota przestaje podbijać w wojnie bez ludzi, losowana przy pierwszych odwiedzinach w statusie `Bidding` |
| `third_bot` | czy flota dodaje trzeciego bota do lobby z człowiekiem |
| `settled` | wojna jest zakończona i nie jest już odwiedzana |

Nowa wojna startuje z ceną 0 na hoście ([`WarehouseWar.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Entities/WarehouseWar.cs)), co równa się początkowemu `last_price`, więc pierwsze odwiedziny nie są liczone jako ludzkie podbicie. Po własnym podbiciu watcher ustawia `last_price` na starą cenę plus krok. Dwa ludzkie podbicia w ciągu jednej sekundy wyglądają jak jedno, bo watcher polluje szczegóły raz na sekundę.

## Dopełnianie lobby

Watcher przechodzi po agentach w kolejności ich id użytkowników jako napisów, pomija członków i odrzuconych botów i zatrzymuje się, gdy nie widziano człowieka, a lobby ma już `MIN_PLAYERS`, czyli 3. Losuje `third_bot` raz na wojnę z szansą `THIRD_BOT_P`, 0,5. Dla każdego kandydata przekazuje do `decide_join` personę, wskazówkę o portfelu (zapamiętany portfel albo bankroll), gałki, liczbę członków floty, liczbę innych wojen samych botów i `third_bot`. Reguły działają w tej kolejności.

| Reguła | Odpowiedź |
|---|---|
| portfel jest poniżej wpisowego albo wojna jest pełna | nie |
| w lobby jest człowiek i dołączyło mniej niż 2 członków floty | tak |
| w lobby jest człowiek, dołączyło 2 członków floty | tak tylko wtedy, gdy `third_bot` jest prawdziwe |
| w lobby jest człowiek, dołączyło 3 lub więcej członków floty | nie |
| w lobby nie ma człowieka | tak tylko wtedy, gdy nie trwa żadna inna wojna samych botów |

Wojna samych botów to taka, która ma członków floty, nie widziano w niej człowieka i nie jest rozliczona. Wynik jest taki, że człowiek otwierający lobby dostaje od razu dwa boty i trzeciego z równymi szansami oraz że flota prowadzi najwyżej jedną własną wojnę naraz. Dołączenie, które da 409, jest zapamiętywane dla wojny, a każdy inny błąd zostawia bota uprawnionego przy następnym pollingu. Persona i gałki są przekazywane do `decide_join` i przez nią nieużywane.

## Podbijanie

Podbicie jest rozważane dla każdej odwiedzonej wojny w statusie `Bidding`. Podbijającym jest losowy członek floty inny niż ostatni podbijający, bo host odrzuca podbicie przez obecnego lidera. Cel wojny bez ludzi jest losowany raz jako część między `bot_war_target_min` (0,4) a `bot_war_target_max` (0,9) środka widełek estymaty. `decide_raise` stosuje potem te reguły w kolejności.

| Reguła | Odpowiedź |
|---|---|
| prowadzi człowiek i losowanie wypada poniżej `p_yield` | brak podbicia, ta sama reguła ustępowania co w aukcjach, liczona po podbiciach człowieka |
| w wojnie jest człowiek i nie prowadzi, bo flota podbiła ostatnia albo nikt jeszcze nie podbił | brak podbicia |
| w wojnie nie ma człowieka i cena osiągnęła cel | brak podbicia |
| w przeciwnym razie | jeden z kroków, które utrzymują cenę w limicie, wybrany losowo, albo brak podbicia, gdy żaden się nie mieści |

Limitem jest pułap, gdy prowadzi człowiek, a w przeciwnym razie wpisowe. Host egzekwuje wpisowe jako limit na każde podbicie ([`WarehouseWar.Raise`](../../../Backend/src/AuctionServer.Modules.Warehouses/Domain/Entities/WarehouseWar.cs)), więc wobec człowieka efektywnym sufitem jest mniejsze z pułapu i wpisowego. W wojnie z człowiekiem flota podbija tylko wtedy, gdy prowadzi człowiek, więc cena rośnie tylko wtedy, gdy popycha ją człowiek.

## Odkodowana wartość

Pułap to `buy_cap` razy ukryta wartość magazynu, a ukryta wartość jest odkodowywana z publicznych widełek estymaty. Host losuje jeden z trzech wariantów na wojnę i zaokrągla obie granice do dziesiątek ([`EstimateGenerator.cs`](../../../Backend/src/AuctionServer.Modules.Warehouses/Application/Estimates/EstimateGenerator.cs)). `decode_true_value` próbuje każdego wariantu. Dzieli dolną granicę przez minimalny mnożnik wariantu, mnoży wynik przez maksymalny mnożnik i porównuje z opublikowaną górną granicą z tolerancją `5 + 5 * max / min`. Wartość jest odkodowana tylko wtedy, gdy pasuje dokładnie jeden wariant.

| Wariant | Minimalny mnożnik | Maksymalny mnożnik |
|---|---|---|
| 1 | 0,3 | 0,7 |
| 2 | 0,8 | 1,2 |
| 3 | 1,3 | 2,5 |

Gdy nie pasuje żaden wariant albo pasuje więcej niż jeden, `human_cap` wraca do `buy_cap * estimate_min / 1.3`. Mnożniki są na sztywno w `ESTIMATE_VARIANTS` i równe tym z [`appsettings.json`](../../../Backend/src/AuctionServer.Api/appsettings.json) hosta. Host daje też wariantom wagi 30, 40 i 30, ale kopia floty niesie wagę 1, a `decode_true_value` nigdy jej nie czyta. Flota używa więc wskazówki, że widełki zdradzają wariant, i używa jej wyłącznie do ochrony człowieka.

## Wynik

Gdy rozliczona wojna miała prowadzącego człowieka, `_record_outcome` woła po kolei `get_warehouse` z tokenem każdego członka. Członek, który jest liderem, oznacza, że wygrała flota, i nic nie jest zapisywane. `ApiError` przy jednym członku pomija tego członka. W przeciwnym razie bierze cenę oficjalną jako sumę cen manifestu, który host ujawnia po rozliczeniu, i pomija wojnę, gdy suma nie jest dodatnia. Zapisuje `Outcome(warehouse_id, "human_won_war", official, current_price, now)`. Marża takiego wyniku to to, o ile cena końcowa została poniżej wartości oficjalnej, a dyrektor czyta ją razem z pozostałymi ([director.md](director.md)).

## Powiązane dokumenty

- [README.md](README.md) - przegląd floty.
- [trading.md](trading.md) - `p_yield` i cechy persony, które watcher wykorzystuje ponownie.
- [director.md](director.md) - gałki `buy_cap` i `yield_base`, które czyta watcher.
- [market-feed.md](market-feed.md) - `OutcomeLedger`, do którego pisze watcher.
- [../backend/warehouses.md](../backend/warehouses.md) - cykl życia wojny na hoście.
