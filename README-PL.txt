CHESS MASTER – pakiet startowy dla Androida
===========================================

To jest startowy projekt aplikacji webowej instalowanej na Androidzie (PWA).
Nie jest to jeszcze gotowy APK. Aplikację trzeba opublikować pod adresem HTTPS,
a następnie dodać do ekranu głównego w Chrome.

WYMAGANE PLIKI SILNIKA
----------------------
Utwórz folder `engine` i umieść w nim DWA pliki z wydania Stockfish.js 19.0.2:

1) stockfish-19-lite-single.js
2) stockfish-19-lite-single.wasm

Źródło:
https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2

Można też pobrać z katalogu npm:
https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/

Silnik Lite Single jest mały (około 1,8 MB z WASM), działa w przeglądarce
bez wielowątkowości i nie wymaga specjalnych nagłówków serwera.

URUCHOMIENIE WYŁĄCZNIE TELEFONEM
--------------------------------
1. Rozpakuj ZIP w aplikacji do obsługi plików.
2. Użyj edytora kodu na Androidzie (np. Acode), jeśli chcesz edytować projekt.
3. Umieść dwa pliki silnika w folderze `engine`.
4. Opublikuj zawartość folderu na hostingu HTTPS obsługującym pliki statyczne.
   Przykładowo można użyć GitHub Pages z przeglądarki telefonu.
5. Otwórz opublikowany adres w Chrome.
6. Z menu Chrome wybierz „Dodaj do ekranu głównego” / „Zainstaluj aplikację”.

WAŻNE OGRANICZENIA PIERWSZEJ WERSJI
----------------------------------
- Reguły szachowe i legalne ruchy obsługuje chess.js 1.4.0 ładowany z CDN.
- Silnik Stockfish uruchamia się lokalnie w Web Workerze.
- Pierwsze uruchomienie wymaga internetu do pobrania biblioteki chess.js.
- Cache aplikacji zapisuje podstawowy interfejs; pełny tryb offline wymaga
  późniejszego dołączenia chess.js lokalnie i cache plików silnika.
- Poziomy i style w tej wersji są ustawieniami uproszczonymi. Nie są rankingami
  ELO ani odtworzeniem prawdziwych partii konkretnych arcymistrzów.
- „Maksymalny (Lite)” oznacza maksymalną głębokość dla małego silnika Lite,
  nie pełną wersję Stockfish. Pełny Stockfish wymaga około 94 MB plików WASM.
- W tej wersji promocja pionka wybiera automatycznie hetmana; rozbudujemy chooser
  w kolejnym etapie.

LICENCJE
--------
Stockfish.js: GPL-3.0
chess.js: BSD-2-Clause
Stockfish: https://github.com/official-stockfish/Stockfish
Stockfish.js: https://github.com/nmrugg/stockfish.js
