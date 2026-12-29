# Tennis Club — Android 0.10.15 con notifiche Firebase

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
Il sito pubblico rimane alla propria versione; l'app Android mostra 0.10.15.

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
