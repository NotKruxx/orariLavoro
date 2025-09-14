import sqlite3
import pandas as pd
import uuid
from datetime import datetime

from google.oauth2.service_account import Credentials
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

# --- CONFIGURAZIONE ---
SPREADSHEET_ID = 'SPREADSHEET_ID'
RANGE_NAME = 'RegistroOre!A:I' 
DB_FILE = "database.sqlite3"

def get_sheet_service():
    """Crea e restituisce un'istanza del servizio Google Sheets."""
    SCOPES = ['https://www.googleapis.com/auth/spreadsheets']
    creds = Credentials.from_service_account_file('credentials.json', scopes=SCOPES)
    return build('sheets', 'v4', credentials=creds)

def setup_database():
    """Inizializza il DB e crea le tabelle necessarie."""
    try:
        con = sqlite3.connect(DB_FILE, check_same_thread=False, detect_types=sqlite3.PARSE_DECLTYPES | sqlite3.PARSE_COLNAMES)
        cur = con.cursor()
        cur.execute("PRAGMA foreign_keys = ON;")
        
        cur.execute("CREATE TABLE IF NOT EXISTS azienda (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL);")
        cur.execute("""
        CREATE TABLE IF NOT EXISTS hours_worked (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            azienda_id INTEGER NOT NULL,
            start_time TIMESTAMP NOT NULL,
            end_time TIMESTAMP,
            lunch_break INTEGER DEFAULT 0,
            notes TEXT,
            sync_id TEXT UNIQUE,
            FOREIGN KEY (azienda_id) REFERENCES azienda(id) ON DELETE CASCADE
        );
        """)
        # Aggiunta della tabella per gli stipendi
        cur.execute("""
        CREATE TABLE IF NOT EXISTS salaries (
            month TEXT PRIMARY KEY,
            amount REAL NOT NULL
        );
        """)

        con.commit()
        print("--- Database e tabelle (incl. salaries) verificate/create con successo. ---")
        return con
    except sqlite3.Error as e:
        print(f"!!! ERRORE CRITICO DURANTE SETUP DATABASE: {e}")
        return None

def get_or_create_azienda(con, nome_azienda):
    """Cerca un'azienda per nome. Se non esiste, la crea. Restituisce sempre l'ID."""
    cur = con.cursor()
    cur.execute("SELECT id FROM azienda WHERE name = ?", (nome_azienda,))
    result = cur.fetchone()
    if result:
        return result[0]
    else:
        cur.execute("INSERT INTO azienda (name) VALUES (?)", (nome_azienda,))
        con.commit()
        return cur.lastrowid

def sync_from_google_sheet(con):
    """Svuota la tabella locale e la ripopola, gestendo dinamicamente le aziende."""
    try:
        service = get_sheet_service()
        result = service.spreadsheets().values().get(spreadsheetId=SPREADSHEET_ID, range=RANGE_NAME).execute()
        values = result.get('values', [])
    except HttpError as e:
        return {"error": f"Errore API Google: {e.reason}. Controlla SPREADSHEET_ID e RANGE_NAME."}
    
    if not values or len(values) < 2: return {"message": "Nessun dato da sincronizzare."}

    cur = con.cursor()
    cur.execute("DELETE FROM hours_worked")
    
    data_rows = values[1:]
    rows_added = 0
    
    for i, row in enumerate(data_rows):
        try:
            if len(row) < 4: continue
            data_str, inizio_str = row[0].strip(), row[3].strip()
            if not data_str or not inizio_str: continue

            nome_azienda = row[7].strip() if len(row) > 7 and row[7] else "Senza Nome"
            azienda_id = get_or_create_azienda(con, nome_azienda)
            sync_id = row[8].strip() if len(row) > 8 and row[8] else str(uuid.uuid4())
            fine_str = row[4].strip() if len(row) > 4 and row[4] else ""
            pausa_str = row[5].strip() if len(row) > 5 and row[5] else ""
            
            day, month = data_str.split('/')
            year = datetime.now().year
            
            start_time = f"{year}-{month.zfill(2)}-{day.zfill(2)} {inizio_str}"
            end_time = f"{year}-{month.zfill(2)}-{day.zfill(2)} {fine_str}" if fine_str else None
            lunch_break = 1 if pausa_str and pausa_str != "00:00:00" else 0

            cur.execute(
                "INSERT INTO hours_worked (azienda_id, start_time, end_time, lunch_break, notes, sync_id) VALUES (?, ?, ?, ?, ?, ?)",
                (azienda_id, start_time, end_time, lunch_break, "Importato da Sheet", sync_id)
            )
            rows_added += 1
        except Exception as e:
            print(f"ERRORE riga #{i+2}: {row}. Motivo: {e}")

    con.commit()
    return {"message": f"Sincronizzazione completata. {rows_added} righe importate."}

def get_all_hours(con):
    query = "SELECT h.id, a.name AS company, h.start_time, h.end_time, h.lunch_break, h.notes FROM hours_worked h JOIN azienda a ON h.azienda_id = a.id ORDER BY h.start_time DESC"
    return pd.read_sql_query(query, con, parse_dates=['start_time', 'end_time'])

def add_work_entry(con, azienda_id, start_time, end_time, lunch_break, notes):
    cur = con.cursor()
    new_sync_id = str(uuid.uuid4())
    start_time_db = start_time.strftime('%Y-%m-%d %H:%M:%S')
    end_time_db = end_time.strftime('%Y-%m-%d %H:%M:%S') if end_time else None
    cur.execute("INSERT INTO hours_worked (azienda_id, start_time, end_time, lunch_break, notes, sync_id) VALUES (?, ?, ?, ?, ?, ?)", (azienda_id, start_time_db, end_time_db, 1 if lunch_break else 0, notes, new_sync_id))
    con.commit()
    return cur.lastrowid

def update_work_entry(con, entry_id, data):
    cur = con.cursor()
    start_time_db = data['start_time'].strftime('%Y-%m-%d %H:%M:%S')
    end_time_db = data['end_time'].strftime('%Y-%m-%d %H:%M:%S') if data['end_time'] else None
    cur.execute( "UPDATE hours_worked SET azienda_id = ?, start_time = ?, end_time = ?, lunch_break = ?, notes = ? WHERE id = ?", (data['azienda_id'], start_time_db, end_time_db, 1 if data['lunch_break'] else 0, data['notes'], entry_id))
    con.commit()
    return entry_id if cur.rowcount > 0 else None

def delete_work_entry(con, entry_id):
    cur = con.cursor()
    cur.execute("DELETE FROM hours_worked WHERE id = ?", (entry_id,))
    con.commit()
    return cur.rowcount > 0

def get_companies(con):
    return pd.read_sql_query("SELECT id, name FROM azienda ORDER BY name", con)

def add_company(con, name):
    cur = con.cursor()
    cur.execute("INSERT OR IGNORE INTO azienda (name) VALUES (?)", (name,))
    con.commit()
    return cur.lastrowid

# --- NUOVE FUNZIONI PER GESTIRE GLI STIPENDI ---

def get_all_salaries(con):
    """Legge tutti gli stipendi salvati dalla tabella `salaries`."""
    query = "SELECT month, amount FROM salaries ORDER BY month DESC"
    return pd.read_sql_query(query, con)

def save_salary(con, month, amount):
    """Salva o aggiorna lo stipendio per un dato mese (upsert)."""
    try:
        cur = con.cursor()
        cur.execute("INSERT OR REPLACE INTO salaries (month, amount) VALUES (?, ?)", (month, amount))
        con.commit()
        return True
    except sqlite3.Error as e:
        print(f"!!! ERRORE durante il salvataggio dello stipendio per il mese {month}: {e}")
        return False