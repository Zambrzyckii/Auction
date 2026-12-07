# Profile: twoja strona, inni gracze i karta

> Wersja polska. Angielski odpowiednik 1:1: [../../en/frontend/profiles.md](../../en/frontend/profiles.md)

Profil gracza to jedyne miejsce, w którym gracz widzi własną tożsamość, zarządza znajomymi i linkami oraz ogląda innych graczy. Pokrywają go dwie strony, własny profil z sekcjami edycji i strona innego gracza tylko do odczytu, a obie rysują tę samą pikselową kartę kolekcjonerską. Ten rozdział opisuje, co ładuje każda strona, relację znajomości z jej jednym przyciskiem, prechecki odzwierciedlające limity hosta oraz grafikę karty ładowaną na żądanie. Endpointy opisuje [backend/profiles.md](../backend/profiles.md).

## Przegląd

| Trasa | Komponent | Woła |
|---|---|---|
| `profile` | `OwnProfile` | `GET /api/profiles/me`, `PUT /api/profiles/me/privacy`, plus wywołania jego sekcji |
| `profiles/:id` | `PlayerProfile` | `GET /api/profiles/{id}`, `GET /api/profiles/me`, `POST /api/profiles/friends/requests`, `POST /api/profiles/friends/requests/{id}/accept`, `DELETE /api/profiles/friends/{userId}` |

Strony i ich sekcje leżą w [`features/profiles/`](../../../Frontend/src/app/features/profiles), a prechecki w [`profile-rules.ts`](../../../Frontend/src/app/features/profiles/profile-rules.ts) i [`social-links.ts`](../../../Frontend/src/app/features/profiles/social-links.ts). Obie trasy stoją za guardem i mają wspólny tekst paska `Your room`, patrz [navigation.md](navigation.md). Żadna ze stron nie ma haka push, więc zmiana pochodząca od innego gracza pojawia się w ciągu jednego pollu.

## Własny profil

[`OwnProfile`](../../../Frontend/src/app/features/profiles/own-profile.ts) odpytuje `GET /api/profiles/me` co 5 sekund. Host odpowiada 404, dopóki profil nie powstanie ze zdarzenia rejestracji, więc żądanie jest opakowane w ponowienie. 404 jest ponawiane co 1,5 sekundy (`PROVISIONING_RETRY_MS`) przez pierwsze 30 sekund od otwarcia strony (`PROVISIONING_WINDOW_MS`), a strona w tym czasie pisze `Setting up your profile…`. Po oknie albo przy każdym innym błędzie porażka trafia do pollera. Strona ma to samo ponawianie przy zakładaniu co portfel, patrz [inventory-and-wallet.md](inventory-and-wallet.md). Każde udane załadowanie zapisuje znajomych w cache nazw profili przez `remember`, patrz [data-flow.md](data-flow.md).

Strona pokazuje `PlayerCard`, pasek XP, link do portfela, tabelę z nazwą użytkownika, poziomem, datą członkostwa i id gracza oraz przełącznik widoczności. `togglePrivacy` wysyła przeciwieństwo `isPrivate` do `PUT /api/profiles/me/privacy` i odświeża poller. Trzy sekcje przyjmują profil i emitują `changed`, które strona zamienia na odświeżenie.

### Znajomi

[`FriendsSection`](../../../Frontend/src/app/features/profiles/friends-section.ts) wypisuje znajomych, każdego z linkiem Send funds do `transfers` z id znajomego w parametrze zapytania `to` i przyciskiem Remove. Wypisuje zaproszenia przychodzące i wychodzące, z Accept i Decline przy pierwszych i Cancel przy drugich, a także zawiera formularz dodawania znajomego. Formularz używa `ProfilePicker`, którego używa strona przelewów, patrz [bank.md](bank.md), więc gracz może wpisać nazwę albo id. `addFriendProblem` pilnuje przycisku Add friend.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | tekst nie jest GUID-em | `Enter a player id (a GUID).` |
| 2 | id jest własnym id gracza | `You cannot befriend yourself` |
| 3 | id jest już znajomym albo ma wychodzące zaproszenie | `Friendship or a pending request already exists` |
| 4 | gracz ma już `MAX_FRIENDS`, 100, znajomych | `You already have 100 friends.` |

`POST /api/profiles/friends/requests` odpowiada `Accepted`, gdy drugi gracz już wcześniej zaprosił, a sekcja ustawia wtedy `You are now friends.`, w przeciwnym razie `Request sent.`. Przyjmowanie i odrzucanie wysyłają żądanie na id zaproszenia. Usunięcie znajomego i anulowanie zaproszenia wychodzącego to to samo wywołanie, `DELETE /api/profiles/friends/{userId}`. Mały canvas `RequestPager` obok listy zaproszeń zapala się i wibruje, gdy rośnie liczba przychodzących.

### Awatar

[`AvatarSection`](../../../Frontend/src/app/features/profiles/avatar-section.ts) trzyma pole pliku i wysyła wybrany plik jako multipart do `PUT /api/profiles/me/avatar`. `avatarFileProblem` odzwierciedla limity hosta.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | plik jest większy niż `AVATAR_MAX_BYTES`, 2 097 152 bajty | `Avatar file exceeds the limit of 2097152 bytes` |
| 2 | plik jest pusty | `Avatar file is empty` |
| 3 | typ nie jest `image/jpeg`, `image/png` ani `image/webp` | `Avatar file must be a jpeg, png or webp image` |

Szablon pokazuje problem dopiero po wybraniu pliku, a przycisk wysyłania pozostaje wyłączony, dopóki sprawdzenie nie przejdzie. Delete avatar pojawia się, gdy profil ma adres awatara. Sam obraz serwuje host i trafia on do karty jako `avatarUrl`.

### Linki społecznościowe

[`SocialLinksSection`](../../../Frontend/src/app/features/profiles/social-links-section.ts) edytuje lokalną kopię, `workingLinks`, i wysyła całą listę przyciskiem Save links do `PUT /api/profiles/me/socials`. Poll, który nadejdzie, gdy gracz ma niezapisane zmiany, nie nadpisuje kopii, bo flaga `linksDirty` zatrzymuje efekt odbijający wejście. Zapis zeruje flagę. `addProblem` pilnuje przycisku Add link.

| Kolejność | Sprawdzenie | Komunikat |
|---|---|---|
| 1 | linki jeszcze się nie załadowały | `Loading…` |
| 2 | lista ma już `MAX_SOCIAL_LINKS`, 6 | `You can keep at most 6 links.` |
| 3 | link dla platformy już istnieje | `You already have a X link.` |
| 4 | url jest pusty | `Enter a url.` |
| 5 | `socialLinkProblem` odrzuca url | patrz niżej |

`socialLinkProblem` wymaga bezwzględnego url z `https` bez danych użytkownika. Siedem z ośmiu `SOCIAL_PLATFORMS` (`Twitch`, `YouTube`, `X`, `Instagram`, `GitHub`, `Steam` i `Discord`) musi wskazywać swoją domenę z `SOCIAL_DOMAINS` albo jej subdomenę, a `Website` nie może być `localhost`, adresem IP ani hostem z portem. Te reguły odzwierciedlają hosta, patrz [backend/profiles.md](../backend/profiles.md), a listy żyją w kliencie jako kopie.

### Pasek XP

[`ProfileXp`](../../../Frontend/src/app/features/profiles/profile-xp.ts) bierze poziom z profilu, a obrót całożyciowy z portfela, który `HudData` już odpytuje, więc nie dodaje żądania. Podaje `playerXp` z [`hub-rules.ts`](../../../Frontend/src/app/features/hub/hub-rules.ts), czyli udział między progami obrotu bieżącego i następnego poziomu, prezentacyjnemu `XpBar`, a pasek nie renderuje niczego, dopóki portfel się nie załaduje. Ta sama drabinka stoi za biurkiem portfela, patrz [inventory-and-wallet.md](inventory-and-wallet.md).

## Profil gracza

[`PlayerProfile`](../../../Frontend/src/app/features/profiles/player-profile.ts) czyta id z migawki trasy i uruchamia dwa pollery, `GET /api/profiles/{id}` co 10 sekund i własny profil gracza co 5 sekund. Własny profil służy tylko do wyliczenia relacji. Każde załadowanie zapisuje profil i jego znajomych w cache nazw. 404 daje `Player not found`, a każdy inny błąd pokazuje swój komunikat.

`relationTo` w [`profile-rules.ts`](../../../Frontend/src/app/features/profiles/profile-rules.ts) zamienia własny profil i id w jedną z pięciu relacji, a strona rysuje dla niej jeden przycisk.

| Relacja | Reguła | Przycisk | Żądanie |
|---|---|---|---|
| `self` | id jest własnym id gracza | brak | |
| `none` | nic nie łączy tych dwóch | Add friend | `POST /api/profiles/friends/requests` |
| `incoming` | id jest w `incomingFriendRequests` | Accept request | `POST` na trasę przyjęcia tego zaproszenia |
| `outgoing` | id jest w `outgoingFriendRequests` | Cancel request | `DELETE /api/profiles/friends/{id}` |
| `friend` | id jest w `friends` | Remove friend | `DELETE /api/profiles/friends/{id}` |

`relationTo` sprawdza po kolei `self`, `friend`, `incoming` i `outgoing`, a potem przechodzi do `none`, więc id, które jest znajomym i jednocześnie jest na liście zaproszeń, liczy się jako znajomy. Po żądaniu strona odświeża oba pollery.

Profil prywatny wraca z poziomem `null`. Strona pokazuje wtedy `This profile is private.`, ukrywa poziom, datę członkostwa, znajomych i linki oraz przekazuje karcie `sealed`. Profil publiczny wypisuje znajomych i linki społecznościowe jako tekst tylko do odczytu.

## Karta

[`PlayerCard`](../../../Frontend/src/app/pixel/profiles/player-card.ts) w [`pixel/profiles/`](../../../Frontend/src/app/pixel/profiles) to komponent prezentacyjny, który przyjmuje nazwę użytkownika, poziom, datę członkostwa, id użytkownika, adres awatara i flagę `sealed`. Grafika to dwa canvasy malowane przez [`card-art.ts`](../../../Frontend/src/app/pixel/profiles/card-art.ts), który komponent ładuje przez `cardArtDeps` w [`card-boot.ts`](../../../Frontend/src/app/pixel/profiles/card-boot.ts) i dynamiczny import. Ten przepis różni się od scen pokojów, patrz [canvas-scenes.md](canvas-scenes.md). `PixelPhoto` i `RequestPager` używają tego samego loadera.

Karta jest wyprowadzana z danych, a nie przechowywana.

| Część | Źródło |
|---|---|
| poziom karty | `tierOf` w `card-tier.ts`, `common` poniżej poziomu 10, `rare` od 10, `epic` od 30, `legend` od 60, `common` dla poziomu `null` |
| numer karty | `cardNumber` w `card-print.ts`, hash id użytkownika zmapowany na `001/300` do `300/300` |
| ton monogramu | `MonogramTonePipe`, ten sam hash modulo 8, używany dla żetonów znajomych |
| linia since | data członkostwa jako miesiąc i rok |

Rosnący poziom odgrywa krótką animację awansu, a zmiana poziomu karty dodaje animację przedruku, obie pomijane przy ograniczonym ruchu. Flaga `sealed` wsuwa na kartę osłonkę. Własna strona ustawia ją z `isPrivate`, a strona gracza z poziomu `null`.

## Powiązane dokumenty

- [README.md](README.md) - przegląd frontendu.
- [data-flow.md](data-flow.md) - pollery i cache nazw profili, które te strony wypełniają.
- [bank.md](bank.md) - `ProfilePicker` i strona przelewów, do której prowadzą linki znajomych.
- [warehouses.md](warehouses.md) - select zaproszeń, który wypisuje znajomych.
- [canvas-scenes.md](canvas-scenes.md) - loader, który współdzielą karta, zdjęcie i pager.
- [../backend/profiles.md](../backend/profiles.md) - endpointy, limity i reguły prywatności.
