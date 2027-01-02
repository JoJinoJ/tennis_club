# Tennis Club — Android 0.10.19 con notifiche Firebase

Questa cartella prepara un'app Android a partire dall'index.html del sito.
Il sito pubblico rimane invariato. Si usano gli stessi account, tornei e risultati Supabase:
le azioni nell'app sono reali, non un database dimostrativo.

## Prima apertura su Windows

1. Installa Node.js 24 o superiore e Android Studio stabile aggiornato
   (almeno 2026.1.4 per Capacitor 9). Completa la configurazione Standard e i download SDK.
2. Scarica l'intero repository: GitHub → Code → Download ZIP. Estrai tutto.
3. Apri la cartella `mobile`. Nella barra del percorso di Esplora file scrivi `cmd` e premi Invio.
4. Copia il tuo `google-services.json` nella cartella `mobile`, accanto a `package.json`.
   Deve appartenere al progetto Firebase `tennis-club-16a3f` e al pacchetto `io.github.jojinoj.tennisclub`.
5. Esegui:

```bat
npm ci
npm run android:open
```

Il secondo comando prepara i file, crea il progetto Android la prima volta, sincronizza i plugin
e apre Android Studio. Attendi che Gradle termini la sincronizzazione.
Se Android Studio chiede gli SDK mancanti, installali. Il progetto generato è `mobile/android`.
Se l'apertura automatica non riesce, usa Open in Android Studio e scegli quella cartella.
Non creare un progetto vuoto con New Project.

## Collegare il telefono

Abilita Opzioni sviluppatore → Debug USB, collega un cavo dati e autorizza il tuo PC sul telefono.
Seleziona il telefono nel menu dei dispositivi Android Studio e premi Run (triangolo verde).
Questo produce una versione di debug firmata automaticamente per il collaudo.
Non è ancora la versione firmata per Google Play. Serve un telefono Android 8 o successivo;
aggiorna Chrome/Android System WebView dal Play Store.

## Cosa provare

- Accesso con un account esistente e riapertura dell'app.
- Ricerca/partecipazione, creazione di un evento, anteprima e conferma calendario CP-SAT.
- Registrazione risultati, ordinamento partite, foto profilo, copia inviti e tasto Indietro.
- Rete assente e ripristinata: i dati richiedono Internet, non vengono messi in coda offline.

## Adattamenti presenti

- HTML e client Supabase inclusi nel pacchetto, senza dipendere dal CDN per caricare il login.
- CP-SAT tramite HTTP nativo con lo stesso token Supabase e gli stessi controlli del server.
  Non occorre aggiungere `https://localhost` ad ALLOWED_ORIGINS per queste richieste native.
- Gli inviti copiati puntano al sito pubblico, non all'indirizzo locale dell'app.
- Il recupero password si completa nel browser sul sito pubblico; poi si torna all'app e si accede.
- Il pulsante Indietro chiude la finestra aperta; dalla schermata principale mette l'app in secondo piano.
- Notifiche Android tramite Firebase: attivazione, prova e disattivazione dal menu notifiche.
  Il logout scollega il dispositivo dall'account; le notifiche di sistema usano un testo generico.

## Ancora da fare prima degli store

Collaudo delle notifiche native, apertura degli inviti direttamente nell'app (Android App Links),
collaudo sul telefono, firma di rilascio, scheda Play Store e informazioni privacy.
Gli inviti restano utilizzabili tramite il sito o inserendo l'ID nell'app.
Non usare la configurazione di debug come release pubblica.

## Aggiornamenti

Mantieni una sola cartella di lavoro. Quando aggiorni il sorgente del sito esegui
`npm run android:sync` prima di Run in Android Studio. Non sovrascrivere la cartella Android
una volta iniziate personalizzazioni o configurata la firma. Esegui `npm test` dopo la sincronizzazione.
Conserva i file di firma fuori da Git e custodiscine una copia sicura quando verranno creati.

Dipendenze fissate nel package-lock.json; usare `npm ci`.
Il build si ferma se cambiano i punti del sito da adattare, per evitare una versione Android incompleta.

## Verifiche svolte

Preparazione asset, creazione/sincronizzazione del progetto Capacitor e test automatici delle
richieste CP-SAT, link pubblici, configurazione e sintassi. La compilazione Gradle e la prova
su un dispositivo Android devono essere eseguite in Android Studio: non sono state eseguite qui.


## Aggiornare una copia già presente sul PC

Chiudi il progetto in Android Studio. Scarica lo ZIP aggiornato del repository ed estrailo
in una cartella temporanea. Copia il contenuto della nuova cartella `mobile` nella tua cartella
`mobile` esistente, sostituendo i file. Conserva la cartella `android` già presente e il tuo
`google-services.json`. Poi esegui `npm ci` e `npm run android:open` dalla stessa cartella di lavoro.
Premi Run sullo stesso emulatore: l'app viene aggiornata mantenendo i dati locali.
Il sito pubblico rimane alla propria versione; l'app Android mostra 0.10.19.

## Configurazione dell'invio automatico (una sola volta)

Database e funzione `push-dispatch` sono predisposti per il progetto Supabase
`uojvmbtqtbkmardgsdsn`. Il lavoro pianificato esistente viene eseguito ogni minuto.
La parte web continua a usare le chiavi VAPID già configurate.

Per Android occorre aggiungere un segreto server:

1. Firebase → progetto Tennis Club → Impostazioni progetto → Account di servizio → Genera nuova chiave privata.
2. Supabase → progetto Tennis Club → Edge Functions → Secrets → aggiungi `FIREBASE_SERVICE_ACCOUNT_JSON`.
3. Come valore incolla l'intero contenuto del JSON dell'account di servizio e salva.

La chiave privata NON è `google-services.json`: va solo nei segreti Supabase,
mai nel repository, nell'app Android o in chat. Per l'invio FCM servono i permessi Firebase Cloud Messaging
nel progetto `tennis-club-16a3f`; il file di un altro progetto viene rifiutato dal mittente.
Se il segreto manca o non è valido, nessuna consegna Android viene consumata e le notifiche web continuano.

Usa un telefono con Google Play Services oppure un emulatore con immagine Google Play.
Per provare: attiva le notifiche nell'app, premi il pulsante di prova e porta l'app in secondo piano.
Attendi il successivo ciclo del lavoro pianificato (circa un minuto, oltre ai tempi della rete).
La prova viene deduplicata per account al minuto e raggiunge i dispositivi registrati di quell'account.
Il database e il dispatcher si possono controllare senza pubblicare token nei log.

## Note di sviluppo

Migrazione: `../supabase/migrations/20261228173326_android_native_push.sql`.
Mittente: `../supabase/functions/push-dispatch/`.
Test database: `tests/native-push.sql` usa transazioni annullate e due utenti esistenti.
Test client: `npm test` dopo `npm run android:sync`.
Test mittente: `deno test --allow-read --allow-env ../supabase/functions/push-dispatch/fcm_test.ts`.
Le consegne Android hanno lease, retry con attesa progressiva (massimo 5 tentativi),
deduplicazione e rimozione dei token solo per un errore FCM esplicito UNREGISTERED.
Sono stati verificati cambio account, permesso negato e revocato, logout durante registrazione,
rotazione del token e assenza di credenziali server. La ricezione reale va collaudata sul dispositivo.

## Richiesta partner nei tornei normali (0.10.16)

Nei 일반대회 di doppio, apri i dettagli oppure 참가선수 → 파트너 요청 · 복식조.
Entrambi devono essere iscritti. Una richiesta alla volta per giocatore; il destinatario può
accettare o rifiutare, il mittente può annullare. Entrambi possono sciogliere una coppia accettata
finché le iscrizioni sono aperte. Le richieste producono notifiche in-app e push sui dispositivi registrati.
Le coppie accettate sono conservate dall'abbinamento automatico NTRP e dalla configurazione manuale.
Prima dell'avvio devono essere risolte le richieste pendenti. Dopo l'avvio la funzione è bloccata.
Uscendo dal torneo durante le iscrizioni, le richieste e la coppia vengono sciolte.

Per questo aggiornamento copia anche il nuovo `index.html` nella cartella principale del progetto,
oltre ai file `mobile`. Conserva `mobile/android` e `mobile/google-services.json`.
Esegui poi `npm ci` e `npm run android:open` dalla cartella mobile, quindi Run in Android Studio.
La migrazione è già stata applicata al progetto collegato; non serve rieseguirla.
Test UI: dalla cartella `tests`, `npm ci` e `node --test ordinary-partners.test.cjs`.
Test database: `tests/ordinary-partners.sql` (tutti i dati di prova sono annullati).

## Aggiornamento elenco notifiche (0.10.17)

L'apertura di 알림 attende un caricamento già in corso; una notifica push richiede poi una
lettura aggiornata. L'elenco aperto si aggiorna automaticamente e include un pulsante 새로고침.
Le richieste partner vengono mostrate anche quando il torneo non è ancora nella lista locale;
un errore relativo a un altro torneo non blocca le richieste partner.
Le notifiche lette restano visibili con la scritta 읽음; quelle nuove hanno 새 알림.
L'apertura dell'elenco non le segna come lette. Gli errori mostrano un messaggio di aggiornamento
incompleto invece di dichiarare che non esistono notifiche. Tornando nell'app si aggiorna l'elenco.

Aggiorna insieme index.html principale e i file mobile: il build ora verifica che le versioni
corrispondano e segnala una copia incompleta. Nessuna nuova migrazione SQL è necessaria.
Test UI: dalla cartella tests esegui `node --test *.test.cjs` dopo `npm ci`.
Verificati caricamenti simultanei, dati inizialmente vecchi, errori parziali e cambio account.

## Pulsante Indietro (0.10.18)

Ogni finestra di dialogo presenta il pulsante ← 뒤로 in alto a sinistra.
È presente anche nelle pagine di creazione e dettaglio dei tornei e nella configurazione NTRP.
Si usano le azioni di ritorno della schermata: risultati → partita, partita → tabellone,
partner → partecipanti, impostazioni della categoria → evento. I passaggi di creazione
conservano i valori; uscendo da un modulo modificato viene chiesto se scartare i dati non salvati.
Il tasto Indietro di Android usa la stessa navigazione. Dalla home mette l'app in secondo piano.
L'aggiornamento comprende anche la correzione di 알림 della versione 0.10.17.
Nessuna nuova migrazione SQL. Aggiorna index.html principale e mobile insieme,
conservando mobile/android e google-services.json, poi esegui npm ci e npm run android:open.
Test della navigazione: `node --test navigation.test.cjs` dalla cartella tests.


## Pulsanti Aggiorna uniformi (0.10.19)

Tutte le sei varianti di 새로고침 usano lo stesso pulsante compatto con icona:
elenco tornei (ricerca, personali e storico), dettagli torneo, tabelloni,
partner, dettaglio 체육대회 e notifiche. Le azioni sono nelle barre superiori
dei rispettivi contenuti. Durante la richiesta compare lo stato di caricamento;
un secondo clic non avvia una richiesta duplicata. In caso di errore il pulsante
torna utilizzabile. Restano inclusi Indietro e le correzioni delle notifiche.

Non serve una migrazione SQL. Per Android aggiornare index.html alla radice e
i file mobile, conservando mobile/android e mobile/google-services.json; poi
eseguire npm ci e npm run android:open dalla cartella mobile, quindi Run.

Verifica: node --test tests/*.test.cjs dalla radice e npm test --prefix mobile.
