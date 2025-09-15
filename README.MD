# Dashboard Orari Lavoro

Una dashboard web per tracciare le ore di lavoro e calcolare gli stipendi. Si collega a un backend locale che salva i dati su un database e può sincronizzarsi con Google Sheets.

## ✨ Funzionalità Principali

-   **Gestione Ore**: Aggiungi, modifica ed elimina le registrazioni delle ore.
-   **Calcolo Stipendi**: Stima gli stipendi mensili basandosi sulle ore lavorate e su una paga oraria media che si auto-calibra.
-   **Compensazione Straordinari**: Gli straordinari vengono usati per compensare eventuali "debiti" di ore ordinarie prima di essere retribuiti.
-   **Dashboard Interattiva**: Grafici e riepiloghi che si aggiornano in tempo reale in base ai filtri applicati.
-   **Persistenza Dati**: Tutti i dati (ore e stipendi) vengono salvati in un database locale tramite API.
-   **Sincronizzazione**: Sincronizza i dati delle ore con un foglio Google Sheets.

## 🛠️ Stack Tecnologico

-   **Frontend**: HTML, CSS (Tailwind CSS), JavaScript, Chart.js
-   **Backend**: Python, FastAPI, Uvicorn
-   **Database**: SQLite
-   **Integrazioni**: Google Sheets API (tramite `gspread`)

---

## 🚀 Setup e Installazione

Per eseguire il progetto, segui questi 3 passaggi per configurare Google, il Backend e il Frontend.

### Passaggio 1: Configurazione di Google Sheets e API

Il backend ha bisogno di credenziali per poter modificare il tuo foglio Google.

1.  **Copia il Template Ufficiale**
    -   Vai al seguente link e crea una tua copia del foglio:
    -   **[Template Google Sheets Ufficiale](https://docs.google.com/spreadsheets/d/1O92UGrTd6JDY2vPbE9IPOW2Vujh_gKZo5BzWcwQa-ts/edit?usp=sharing)**
    -   Questo foglio ha già la struttura di colonne corretta.

2.  **Crea le Credenziali API**
    -   Vai sulla [Google Cloud Console](https://console.cloud.google.com/) e crea un nuovo progetto.
    -   Nel progetto, abilita le API: `Google Drive API` e `Google Sheets API`.
    -   Vai su "API e servizi" > "Credenziali", clicca "Crea credenziali" e scegli **"Account di servizio"**.
    -   Una volta creato, entra nell'account di servizio, vai alla scheda **"Chiavi"**, clicca "Aggiungi chiave" > "Crea nuova chiave" e scegli il formato **JSON**.
    -   Un file `.json` verrà scaricato. Rinominalo in `credentials.json` e **non condividerlo mai**.

3.  **Condividi il Foglio Google**
    -   Apri il file `credentials.json` e copia l'indirizzo email che trovi nel campo `"client_email"`.
    -   Nel tuo foglio Google, clicca sul pulsante **"Condividi"** in alto a destra.
    -   Incolla l'email e assegna il ruolo di **Editor**.

### Passaggio 2: Configurazione del Backend

1.  **Sposta le Credenziali**
    -   Copia il file `credentials.json` nella cartella del backend.
    -   Ricordati di cambiare l id dello spreadsheet all' interno del file database.py nella riga `SPREADSHEET_ID = 'SPREADSHEET_ID'`

2.  **Prepara l'Ambiente Python**
    -   Apri un terminale nella cartella del backend e crea un ambiente virtuale:
        ```bash
        python -m venv venv
        ```
    -   Attiva l'ambiente:
        -   **Windows**: `.\venv\Scripts\activate`
        -   **macOS/Linux**: `source venv/bin/activate`

3.  **Installa le Dipendenze**
    -   Esegui questo comando per installare tutte le librerie necessarie:
        ```bash
        pip install -r requirements.txt
        ```

4.  **Avvia il Server**
    -   Lancia il backend con questo comando:
        ```bash
        uvicorn main:app --reload --host 0.0.0.0
        ```
    -   Il server sarà attivo all'indirizzo `http://127.0.0.1:8000`.

### Passaggio 3: Esecuzione del Frontend

1.  **Avvia il Server Web**
    -   Apri un **secondo terminale** nella cartella del progetto.
    -   Se hai Python installato, esegui questo semplice server web:
        ```bash
        python3 -m http.server 8080
        ```
    -   (In alternativa, usa un'estensione come "Live Server" su Visual Studio Code).

2.  **Apri la Dashboard**
    -   Apri il tuo browser e vai all'indirizzo: `http://localhost:8080`.

---

## 🎯 Obiettivi Futuri (Roadmap)

Questo progetto ha delle solide basi, ma ci sono diverse aree di miglioramento per renderlo ancora più potente e accessibile.

-   **Miglioramenti all'Usabilità e Personalizzazione**: Implementare funzionalità avanzate per migliorare l'esperienza utente: un **tema scuro (dark mode)**, una **vista a calendario** per la visualizzazione delle ore, la possibilità di impostare **tariffe orarie personalizzate** per ogni azienda e un sistema di **backup e ripristino** del database per garantire la sicurezza dei dati.

-   **Containerizzazione con Docker**: Creare un'immagine Docker che includa sia il backend che il frontend, configurabile tramite un singolo file `docker-compose.yml` e un file `config.json`. Questo semplificherebbe drasticamente il setup per nuovi utenti, riducendolo a un solo comando.

-   **Gestione Multi-Azienda Avanzata**: Sviluppare una sezione dedicata dove si possano definire tariffe orarie e regole di straordinario specifiche per ogni azienda (espandendo il punto precedente). La dashboard potrebbe poi mostrare statistiche filtrate per singola azienda.

-   **Autenticazione Multi-Utente**: Implementare un sistema di login/registrazione per permettere a più utenti di usare la stessa istanza dell'applicazione, ognuno con i propri dati isolati e sicuri.

---

## 🤝 Contributi

I contributi sono i benvenuti! Per favore, apri una issue per segnalare bug o proporre nuove idee usando i template forniti nel repository.