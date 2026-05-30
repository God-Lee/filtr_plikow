# TODO

Ten plik opisuje kierunki rozwoju aplikacji z perspektywy workflow użytkownika. Celem nie jest dopisywanie przypadkowych funkcji, tylko skracanie czasu od wejścia do aplikacji do poprawnie zakończonej operacji na plikach.

## Główny cel

Użytkownik ma móc:

1. szybko wejść w właściwy projekt,
2. zawęzić pliki bez gubienia kontekstu,
3. wykonać seryjną operację na właściwym zbiorze,
4. obsłużyć wyjątki bez ręcznego przeklikiwania wszystkiego,
5. wrócić do pracy po przerwaniu bez zaczynania od zera.

## Priorytety workflow

- Skrócić czas wejścia w pracę.
- Ograniczyć liczbę przełączeń między widokami i stanami.
- Zmniejszyć ryzyko pomyłki przy operacjach seryjnych.
- Zmniejszyć koszt obsługi wyjątków i błędów.
- Ułatwić wznawianie przerwanej sesji.

## Teraz

### T-001 Uporządkować start sesji

- Status: propozycja
- Cel workflow: po otwarciu aplikacji użytkownik ma od razu wiedzieć, co zrobić dalej i gdzie wrócić.
- Problem:
  obecny start nadal wymaga kilku decyzji naraz: wybór projektu, przypomnienie sobie ostatniego kroku, wybór widoku i ustawienie filtrów.
- Kierunek:
  wprowadzić jasny flow wejścia: `ostatni projekt / ulubione / wybór nowego`, a potem od razu pokazać ostatni sensowny stan pracy.
- Efekt:
  mniej czasu na orientację i mniej przypadkowego zaczynania od pustego stanu.

### T-002 Domknąć workflow selekcji

- Status: propozycja
- Cel workflow: użytkownik ma budować zestaw plików etapami bez obawy, że zgubi wybór.
- Problem:
  selekcja już nie resetuje się przy filtrach, ale sam workflow nadal można jeszcze uprościć i lepiej komunikować.
- Kierunek:
  traktować zaznaczenie jako osobny roboczy koszyk, widoczny stale w kontekście bieżącej pracy.
- Efekt:
  łatwiej przechodzić od `szukam` do `działam`, bez powtarzania tego samego filtrowania.

### T-003 Zmienić model pracy z wyjątkami

- Status: propozycja
- Cel workflow: użytkownik ma najpierw zrobić 80-90% pracy wsadowo, a dopiero potem zająć się wyjątkami.
- Problem:
  gdy poprawne i problematyczne przypadki są wymieszane, użytkownik traci rytm pracy i musi podejmować za dużo mikrodecyzji.
- Kierunek:
  po operacji seryjnej prowadzić użytkownika do kolejki wyjątków: błędy, ostrzeżenia, konflikty, brakujące dane.
- Efekt:
  główny workflow staje się szybki, a wyjątki są obsługiwane świadomie jako osobny etap.

### T-004 Uspójnić przejście Filtr -> Nazywanie -> Odkodowanie

- Status: propozycja
- Cel workflow: przejście między widokami ma być naturalną kontynuacją pracy, a nie zmianą kontekstu.
- Problem:
  jeśli użytkownik przechodzi do kolejnego widoku, musi mieć pewność, co dokładnie zostało przekazane i na czym teraz pracuje.
- Kierunek:
  zachować jeden ciąg roboczy: `wybrałem -> zaznaczyłem -> przekazałem -> wykonałem -> wróciłem`.
- Efekt:
  mniej niepewności, czy akcja dotyczy właściwego zestawu plików.

### T-004a Dodać moduł Standard

- Status: propozycja
- Cel workflow: nowy użytkownik ma w jednym miejscu szybko zrozumieć strukturę nazwy, znaczenie segmentów i używane kody.
- Problem:
  wiedza o standardzie jest dziś rozproszona między Excelem, logiką aplikacji i samym doświadczeniem użytkownika.
- Kierunek:
  dodać moduł z prostą, interaktywną instrukcją standardu nazewnictwa, opartą o te same dane, których używają pozostałe moduły.
- Efekt:
  krótszy onboarding, mniej zgadywania i mniej błędów wynikających z nieznajomości skrótów.

## Następne

### T-005 Dodać workflow "wznów pracę"

- Status: propozycja
- Cel workflow: po zamknięciu aplikacji albo przerwaniu pracy użytkownik wraca dokładnie tam, gdzie skończył.
- Problem:
  ponowne ustawianie projektu, filtrów, zaznaczeń i kontekstu kosztuje za dużo czasu.
- Kierunek:
  zapisywać stan sesji roboczej jako świadomy checkpoint, który można przywrócić.
- Efekt:
  aplikacja wspiera pracę przerywaną, a nie tylko jednorazowe sesje.

### T-006 Wprowadzić workflow preflight przed operacją zbiorczą

- Status: propozycja
- Cel workflow: przed kopiowaniem, zmianą nazw albo eksportem użytkownik widzi krótki, praktyczny przegląd ryzyk.
- Problem:
  przy pracy wsadowej najdroższe są błędy zauważone dopiero po wykonaniu operacji.
- Kierunek:
  przed wykonaniem akcji zbiorczej pokazywać krótki etap kontroli: ile plików, ile wyjątków, jakie są potencjalne konflikty, co zostanie pominięte.
- Efekt:
  mniej cofania pracy i mniej ostrożnego, ręcznego sprawdzania wszystkiego.

### T-007 Zbudować workflow "najpierw decyzje globalne"

- Status: propozycja
- Cel workflow: użytkownik najpierw ustala reguły wspólne, a dopiero potem dotyka pojedynczych rekordów.
- Problem:
  przy dużych zestawach plików ręczne poprawianie wiersz po wierszu szybko zabija tempo.
- Kierunek:
  prowadzić użytkownika przez kolejność:
  `ustal domyślne wartości -> zastosuj do zbioru -> pokaż odstępstwa -> popraw wyjątki`.
- Efekt:
  większość pracy staje się seryjna i przewidywalna.

### T-007a Przygotować migracje standardu i słowników

- Status: propozycja
- Cel workflow: zmiany w standardzie mają rozlewać się przewidywalnie na Filtr, Nazywanie i Odkodowanie bez ręcznego poprawiania każdego modułu osobno.
- Problem:
  aplikacja ma już wspólne słowniki kodów, ale część logiki i kolejności segmentów nadal jest zapisana lokalnie w różnych miejscach.
- Kierunek:
  rozdzielić lekkie zmiany słownikowe od zmian strukturalnych i przygotować mechanizm migracji dla standardu oraz powiązanych słowników.
- Efekt:
  rzadsze, ale większe zmiany w standardzie będą możliwe bez chaosu i bez ukrytych regresji między modułami.

### T-008 Ograniczyć "martwe przebiegi" po interfejsie

- Status: propozycja
- Cel workflow: użytkownik ma wykonywać mniej ruchów tylko po to, żeby zorientować się w stanie aplikacji.
- Problem:
  jeśli ważne informacje są rozrzucone między nagłówkiem, tabelą, filtrami i przyciskami, rośnie koszt poznawczy.
- Kierunek:
  uporządkować ekran wokół jednego roboczego pytania na danym etapie:
  `co teraz przeglądam`, `co jest zaznaczone`, `co mogę zrobić jako następny krok`.
- Efekt:
  mniej patrzenia po całym ekranie i mniej pomyłek przy szybkiej pracy.

## Później

### T-009 Dodać workflow presetów pracy

- Status: propozycja
- Cel workflow: użytkownik wraca do powtarzalnych scenariuszy bez ręcznego odtwarzania kroków.
- Problem:
  wiele operacji najpewniej będzie się powtarzać dla podobnych projektów i podobnych zestawów plików.
- Kierunek:
  potraktować najczęstsze przebiegi pracy jako gotowe scenariusze do uruchomienia i dostrojenia.
- Efekt:
  aplikacja skraca nie tylko pojedyncze kliknięcia, ale całe powtarzalne sekwencje pracy.

### T-010 Rozwinąć workflow keyboard-first

- Status: propozycja
- Cel workflow: zaawansowany użytkownik ma móc przejść główny flow bez ciągłego sięgania po myszkę.
- Problem:
  przy częstym użyciu największe straty czasu to drobne ruchy i przełączanie uwagi.
- Kierunek:
  zdefiniować najważniejszą ścieżkę klawiaturową dla `wybór projektu -> filtr -> selekcja -> akcja`.
- Efekt:
  szybsza praca operacyjna i lepsze poczucie kontroli.

### T-011 Dodać workflow podsumowania po akcji

- Status: propozycja
- Cel workflow: po wykonaniu operacji użytkownik od razu wie, co poszło dobrze, co wymaga reakcji i co może zrobić dalej.
- Problem:
  sama informacja, że "akcja się wykonała", nie wystarcza przy pracy na większej liczbie plików.
- Kierunek:
  po każdej większej operacji dawać krótki raport roboczy: wynik, wyjątki, możliwe następne kroki.
- Efekt:
  mniej ręcznego sprawdzania i mniej niepewności po zakończeniu zadania.

### T-012 Dodać panel słownika wyszukiwania

- Status: propozycja
- Cel workflow: administrator ma aktualizować opisy i aliasy kodów bez ręcznego edytowania plików konfiguracyjnych.
- Problem:
  eksport XLSX pomaga zebrać braki, ale docelowo obsługa słownika powinna być możliwa bez pośredniego pliku roboczego.
- Kierunek:
  dodać panel administracyjny do przeglądania, zatwierdzania i publikowania zmian w słowniku `Po ludzku` oraz aliasach wyszukiwania.
- Efekt:
  łatwiejsze utrzymanie wyszukiwarki dopasowanej do firmowego języka.

### T-013 Aktualizować słownik bez wydawania aplikacji

- Status: propozycja
- Cel workflow: nowe aliasy wyszukiwania mają trafiać do użytkowników szybciej niż pełna aktualizacja programu.
- Problem:
  słownik bundlowany z aplikacją wymaga wydania nowej wersji przy każdej zmianie.
- Kierunek:
  dodać mechanizm pobierania podpisanej lub kontrolowanej wersji słownika ze wspólnej lokalizacji.
- Efekt:
  wyszukiwarka może poprawiać się iteracyjnie bez opóźnień związanych z dystrybucją aplikacji.

### T-014 Analizować pliki analityczne przez LLM

- Status: propozycja
- Cel workflow: przykłady wyszukiwań użytkowników mają automatycznie wskazywać braki w słowniku i problemy w wynikach.
- Problem:
  pojedynczy plik analityczny jest użyteczny, ale dopiero zbiorcza analiza wielu instalacji pokazuje realne wzorce.
- Kierunek:
  zapisywać zanonimizowane pliki analityczne w formacie masowo przetwarzalnym i przygotować proces analizy przez model LLM.
- Efekt:
  kolejne aliasy i poprawki wyszukiwarki wynikają z faktycznego użycia aplikacji, a nie z ręcznego zgadywania.

## Jak korzystać z tego pliku

- Gdy wybieramy następny etap prac, priorytetyzujemy workflow, nie listę pojedynczych funkcji.
- Każde nowe zadanie warto powiązać z jednym z punktów powyżej.
- Jeśli pojawia się nowy pomysł, dopisujemy go najpierw jako problem w przebiegu pracy użytkownika, a dopiero później jako rozwiązanie techniczne.
