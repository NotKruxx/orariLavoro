from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
import pandas as pd

# Importa il nostro modulo database
import database

# --- Modelli di Dati Pydantic ---
class Company(BaseModel):
    id: int
    name: str

class CompanyCreate(BaseModel):
    name: str

class HourEntry(BaseModel):
    id: int
    company: str
    start_time: datetime
    end_time: Optional[datetime]
    lunch_break: bool
    notes: Optional[str]

class HourEntryCreate(BaseModel):
    azienda_id: int
    start_time: datetime
    end_time: Optional[datetime] = None
    lunch_break: bool = False
    notes: Optional[str] = None

# Modelli per gli Stipendi
class SalaryCreate(BaseModel):
    month: str  # Formato atteso: "YYYY-MM"
    amount: float

class SalaryInfo(BaseModel):
    month: str
    amount: float

# --- Inizializzazione dell'App FastAPI ---
app = FastAPI(title="Orari Lavoro API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Inizializza la connessione al database all'avvio
db_connection = database.setup_database()

# --- Endpoint dell'API ---

@app.get("/hours", response_model=List[HourEntry])
def read_all_hours():
    """Endpoint per leggere tutte le ore dal database."""
    if not db_connection:
        raise HTTPException(status_code=500, detail="Connessione al database non riuscita.")
    df = database.get_all_hours(db_connection)
    df['lunch_break'] = df['lunch_break'].astype(bool)
    
    # Rimuovi il fuso orario per compatibilità Pydantic
    if 'start_time' in df.columns and pd.api.types.is_datetime64_any_dtype(df['start_time']):
        df['start_time'] = df['start_time'].dt.tz_localize(None)
    if 'end_time' in df.columns and pd.api.types.is_datetime64_any_dtype(df['end_time']):
        df['end_time'] = df['end_time'].dt.tz_localize(None)
        
    return df.to_dict(orient='records')

@app.post("/hours", response_model=HourEntry, status_code=201)
def create_work_entry(entry: HourEntryCreate):
    """Endpoint per creare una nuova registrazione di ore."""
    new_id = database.add_work_entry(db_connection, **entry.dict())
    df = database.get_all_hours(db_connection)
    new_entry = df[df['id'] == new_id].iloc[0].to_dict()
    new_entry['lunch_break'] = bool(new_entry['lunch_break'])
    return new_entry

@app.put("/hours/{entry_id}", response_model=HourEntry)
def update_work_entry(entry_id: int, entry: HourEntryCreate):
    """Endpoint per aggiornare una registrazione esistente."""
    updated_id = database.update_work_entry(db_connection, entry_id, entry.dict())
    if not updated_id:
        raise HTTPException(status_code=404, detail="Voce non trovata")
    df = database.get_all_hours(db_connection)
    updated_entry = df[df['id'] == updated_id].iloc[0].to_dict()
    updated_entry['lunch_break'] = bool(updated_entry['lunch_break'])
    return updated_entry

@app.delete("/hours/{entry_id}", status_code=200)
def remove_work_entry(entry_id: int):
    """Endpoint per cancellare una registrazione."""
    success = database.delete_work_entry(db_connection, entry_id)
    if not success:
        raise HTTPException(status_code=404, detail="Voce non trovata")
    return {"message": "Voce cancellata con successo"}

@app.get("/companies", response_model=List[Company])
def read_companies():
    """Endpoint per leggere tutte le aziende."""
    return database.get_companies(db_connection).to_dict(orient='records')

@app.post("/companies", response_model=Company, status_code=201)
def create_company(company: CompanyCreate):
    """Endpoint per creare una nuova azienda."""
    new_id = database.add_company(db_connection, company.name)
    if new_id is None:
        raise HTTPException(status_code=409, detail="Azienda con questo nome già esistente")
    return {"id": new_id, "name": company.name}

# --- NUOVI ENDPOINT PER LA GESTIONE DEGLI STIPENDI ---

@app.get("/salaries", response_model=List[SalaryInfo])
def get_salaries():
    """Recupera tutti gli stipendi reali salvati."""
    if not db_connection:
        raise HTTPException(status_code=500, detail="Connessione al database non riuscita.")
    salaries_df = database.get_all_salaries(db_connection)
    return salaries_df.to_dict(orient='records')

@app.post("/salaries", status_code=200)
def save_salary(salary: SalaryCreate):
    """Salva o aggiorna lo stipendio reale di un mese."""
    if not db_connection:
        raise HTTPException(status_code=500, detail="Connessione al database non riuscita.")
    success = database.save_salary(db_connection, salary.month, salary.amount)
    if not success:
        raise HTTPException(status_code=500, detail="Impossibile salvare lo stipendio nel database.")
    return {"message": f"Stipendio per il mese {salary.month} salvato con successo."}

@app.post("/sync-sheet", status_code=200)
def trigger_sync():
    """Avvia la sincronizzazione da Google Sheets."""
    result = database.sync_from_google_sheet(db_connection)
    if "error" in result:
        raise HTTPException(status_code=500, detail=result["error"])
    return result