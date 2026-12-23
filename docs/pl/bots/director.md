# Dyrektor: gałki i prawa sterowania

> Wersja polska. Angielski odpowiednik 1:1: [../../en/bots/director.md](../../en/bots/director.md)

Dyrektor to jedyna część floty, która zmienia swoje zachowanie w czasie działania. Raz na minutę patrzy, jak ludziom poszło z botami, ile aukcji jest żywych i jak wolno potwierdzane są oferty, i przesuwa kilka liczb, które czytają polityki. Ten rozdział opisuje hojność i wyprowadzone z niej gałki, trzy prawa sterowania, pętlę jako całość, dwie podobne do siebie mediany sag oraz test, który pokazuje zbieżność hojności.

## Przegląd

| Plik | Rola |
|---|---|
| [`director/controller.py`](../../../Bots/src/auction_bots/director/controller.py) | `Director`, `control_step`, `liveness_step` i `saga_rate_step` |
| [`director/knobs.py`](../../../Bots/src/auction_bots/director/knobs.py) | `Knobs` i `Knobs.from_generosity` |

## Pętla sterowania

Diagram pokazuje, co czyta `Director.step()`, trzy kroki, które wykonuje, gałki, które publikuje, i kubełek, którym steruje.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../diagrams/bots-director-01-control-loop.dark.svg">
  <img alt="Diagram pętli sterowania dyrektora" src="../../diagrams/bots-director-01-control-loop.svg">
</picture>

1. Krok zasilają trzy wejścia. Ledger daje ostatnie 50 ludzkich wyników z ich marżami, stan rynku daje żywe aukcje, a współdzielona w całej flocie kolejka deque daje opóźnienia sag zebrane od ostatniego kroku.
2. `control_step` potrzebuje co najmniej 5 wyników. Błąd liczy jako docelową marżę 0,15 minus medianę marży, zostawia hojność w spokoju, gdy błąd mieści się w strefie martwej 0,03, a w przeciwnym razie dodaje połowę błędu i trzyma wynik między 0 a 1.
3. `liveness_step` mnoży tempo wystawiania przez 1,25, gdy żywych jest mniej niż 20 aukcji, i przez 0,75, gdy więcej niż 30, i trzyma tempo między 1,0 a 10,0.
4. `saga_rate_step` zmniejsza o połowę tempo kubełka sag, gdy mediana opóźnienia przekracza 12 sekund, ale nigdy poniżej 0,05 żądania na sekundę, przywraca 0,5, gdy jest poniżej 9 sekund, i nic nie zmienia pomiędzy ani bez nowych opóźnień.
5. `Knobs.from_generosity` zamienia hojność w `buy_cap`, `sell_bonus` i `yield_base` i przepuszcza tempo wystawiania bez zmian. Agenci dostają wszystkie cztery wartości, a watcher dostaje `buy_cap` i `yield_base`. Nowe tempo trafia do kubełka sag przez `set_rate`.
6. Przerywane krawędzie zamykają pętlę przez backend i feed zdarzeń. Oferty i wystawienia agentów zmieniają ceny, które stają się nowymi wynikami, każda potwierdzona oferta daje opóźnienie sagi, a watcher dopisuje do ledgera wyniki `human_won_war`.

`Director.run` woła `step` co `interval_s` (60 sekund) i loguje awarię kroku bez zatrzymywania pętli. Po każdym kroku loguje linię `knobs` z hojnością, tempem wystawiania, tempem sag, liczbą żywych aukcji i liczbą przeczytanych wyników.

## Gałki

`Knobs` to zamrożona dataclass, a `from_generosity` najpierw obcina hojność do 0 i 1.

| Gałka | Wzór | Przy 0,3 (start) | Przy 0 | Przy 1 |
|---|---|---|---|---|
| `buy_cap` | `0.95 - 0.45 * g` | 0,815 | 0,95 | 0,5 |
| `sell_bonus` | `1.0 + 0.6 * g` | 1,18 | 1,0 | 1,6 |
| `yield_base` | `0.3 + 0.5 * g` | 0,45 | 0,3 | 0,8 |
| `listing_rate` | przepuszczane bez zmian | bieżące tempo | bieżące tempo | bieżące tempo |

Wyższa hojność jest lepsza dla ludzi we wszystkich trzech wzorach. Niższy `buy_cap` sprawia, że boty wcześniej przestają licytować przeciw człowiekowi, wyższy `sell_bonus` sprawia, że wyżej wyceniają przedmiot człowieka, a wyższy `yield_base` sprawia, że częściej ustępują człowiekowi. Gdzie każda gałka wchodzi do decyzji, opisują [trading.md](trading.md) i [warehouse-wars.md](warehouse-wars.md). `Director` buduje świeże `Knobs` przy każdym odczycie `director.knobs`, a agenci i watcher czytają tę właściwość w chwili każdej decyzji.

## Trzy prawa sterowania

`control_step` to czysta funkcja hojności, wyników i ustawień `[director]`. Mediana marży poniżej 0,15 oznacza, że ludziom poszło gorzej niż w celu, więc błąd jest dodatni, a hojność rośnie. Ustawienia to `window` 50, `min_outcomes` 5, `target_margin` 0,15, `gain` 0,5, `dead_zone` 0,03 i `generosity_start` 0,3. Cichy rynek z mniej niż 5 wynikami zostawia startowe gałki bez zmian.

`liveness_step` dąży do tego, żeby liczba żywych aukcji mieściła się między `active_listings_min` (20) a `active_listings_max` (30). Liczba to `len(state.active())`, czyli każdy widok w stanie rynku, więc obejmuje aukcje graczy i widoki, które jeszcze nie zostały wyczyszczone. Tempo wystawiania to liczba wystawień na minutę dla całej floty, startuje od `listing_rate_start` 6,0 i jest ograniczone przez `listing_rate_min` i `listing_rate_max`. Współczynniki 1,25 i 0,75 to stałe w funkcji.

`saga_rate_step` chroni potok doręczania hosta. Kubełek sag startuje od `saga_rate_per_s` (0,5) z zapasem 5. Mediana opóźnienia powyżej `saga_slow_p50_s` (12 sekund) zmniejsza bieżące tempo o połowę, najniżej do `saga_rate_min_per_s` (0,05), a poniżej `saga_fast_p50_s` (9 sekund) przywraca skonfigurowane tempo. Krok czyści opóźnienia, które przeczytał, więc stara wolna passa liczy się raz, a minuta bez potwierdzonej oferty nie zmienia tempa. Blisko dolnej granicy krok może widzieć jedno lub dwa opóźnienia, więc jedna wolna oferta może zmniejszyć tempo o połowę, a jedna szybka je przywraca. Obie zasady wynikają z 2026-12-19, gdy zawieszona flota co minutę dzieliła tempo na pół na zamrożonej medianie, aż doszło do 0.

## Dwie mediany sag

Flota raportuje medianę sag w dwóch miejscach i nie jest to ta sama liczba.

| Gdzie | Okno | Do czego służy |
|---|---|---|
| `Director._latencies` | opóźnienia całej floty od ostatniego kroku, najwyżej 200 | `saga_rate_step` |
| `saga_p50_s` w linii `fleet summary` | ostatnie 20 opóźnień każdego agenta, zebrane razem | tylko linia logu |

Każdy agent zgłasza opóźnienie potwierdzonej oferty dyrektorowi przez `on_saga_latency` i trzyma też własną listę. Opóźnienie to czas od chwili tuż przed żądaniem oferty, po kubełku sag, do momentu, gdy stan zobaczył potwierdzające zdarzenie `BidPlaced`. Czytelnik, który porównuje podsumowanie z decyzjami dyrektora, powinien pamiętać o obu oknach.

## Test zbieżności

[`test_director_converges_within_twenty_steps`](../../../Bots/tests/sim/test_guarantees.py) uruchamia `control_step` przez 25 kroków od hojności 0 i 1. Modeluje marżę wyników jako 0,02 plus 0,30 razy hojność plus szum i sprawdza, że hojność zostaje między 0 a 1, że od kroku 20 mediana marży jest w odległości 0,04 od celu i że znak zmiany odwraca się co najwyżej dwa razy. Test to pętla numeryczna nad `control_step` i nie używa symulatora.

## Powiązane dokumenty

- [README.md](README.md) - przegląd floty i jej znane luki.
- [market-feed.md](market-feed.md) - ledger i stan, które czyta dyrektor.
- [trading.md](trading.md) - jak polityki używają `buy_cap`, `sell_bonus`, `yield_base` i `listing_rate`.
- [warehouse-wars.md](warehouse-wars.md) - watcher, który czyta `buy_cap` i `yield_base`.
- [operations.md](operations.md) - ustawienia `[director]`, `[listing]` i `[budget]`.
