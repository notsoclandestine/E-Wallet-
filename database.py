import os
import sqlite3
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'wallet.db')
SCHEMA_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'database', 'schema.sql')

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    """Initializes the database using schema.sql if it doesn't already have the tables."""
    if not os.path.exists(SCHEMA_PATH):
        raise FileNotFoundError(f"Schema file not found at {SCHEMA_PATH}")
    
    with open(SCHEMA_PATH, 'r') as f:
        schema_sql = f.read()
        
    conn = get_db_connection()
    try:
        conn.executescript(schema_sql)
        conn.commit()
    finally:
        conn.close()

def get_user(user_id):
    """Retrieve user details by user_id."""
    conn = get_db_connection()
    try:
        user = conn.execute('SELECT * FROM users WHERE user_id = ?', (user_id,)).fetchone()
        if user:
            return dict(user)
        return None
    finally:
        conn.close()

def create_user(user_id, phone, pin_hash, balance, account_holder, account_number, ifsc, upi):
    """Insert a new user and add their initial deposit as a transaction."""
    conn = get_db_connection()
    try:
        conn.execute('BEGIN TRANSACTION')
        # Insert user
        conn.execute('''
            INSERT INTO users (user_id, phone, pin, balance, account_holder, account_number, ifsc, upi)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ''', (user_id, phone, pin_hash, balance, account_holder, account_number, ifsc, upi))
        
        # Insert initial deposit transaction
        date_str = datetime.utcnow().isoformat() + 'Z'
        conn.execute('''
            INSERT INTO transactions (user_id, type, amount, date)
            VALUES (?, 'deposit', ?, ?)
        ''', (user_id, balance, date_str))
        
        conn.commit()
        return True
    except sqlite3.Error as e:
        conn.rollback()
        raise e
    finally:
        conn.close()

def update_pin(user_id, new_pin_hash):
    """Reset / update user PIN hash."""
    conn = get_db_connection()
    try:
        conn.execute('UPDATE users SET pin = ? WHERE user_id = ?', (new_pin_hash, user_id))
        conn.commit()
        return True
    finally:
        conn.close()

def execute_transaction(user_id, tx_type, amount):
    """
    Executes a transaction (deposit/withdrawal).
    Updates user's balance and creates a transaction record within a database transaction.
    """
    if amount <= 0:
        raise ValueError("Amount must be greater than zero.")
        
    conn = get_db_connection()
    try:
        conn.execute('BEGIN TRANSACTION')
        
        # Lock user row for update
        user = conn.execute('SELECT balance FROM users WHERE user_id = ?', (user_id,)).fetchone()
        if not user:
            raise ValueError("User not found.")
            
        current_balance = user['balance']
        
        if tx_type == 'withdraw':
            if current_balance < amount:
                raise ValueError("Insufficient balance.")
            new_balance = current_balance - amount
        elif tx_type == 'deposit':
            new_balance = current_balance + amount
        else:
            raise ValueError("Invalid transaction type.")
            
        # Update user balance
        conn.execute('UPDATE users SET balance = ? WHERE user_id = ?', (new_balance, user_id))
        
        # Record transaction
        date_str = datetime.utcnow().isoformat() + 'Z'
        conn.execute('''
            INSERT INTO transactions (user_id, type, amount, date)
            VALUES (?, ?, ?, ?)
        ''', (user_id, tx_type, amount, date_str))
        
        conn.commit()
        return new_balance
    except Exception as e:
        conn.rollback()
        raise e
    finally:
        conn.close()

def get_transactions(user_id):
    """Retrieve all transactions for a specific user, sorted from newest to oldest."""
    conn = get_db_connection()
    try:
        rows = conn.execute('''
            SELECT type, amount, date FROM transactions 
            WHERE user_id = ? 
            ORDER BY id DESC
        ''', (user_id,)).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()
