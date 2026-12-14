from flask import Flask, render_template, request, jsonify, session
from werkzeug.security import generate_password_hash, check_password_hash
import database

app = Flask(__name__)
app.secret_key = 'ewallet_secret_key_change_me_in_production'

# Initialize database on startup
database.init_db()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/check-user', methods=['POST'])
def check_user():
    data = request.get_json()
    if not data or 'user_id' not in data:
        return jsonify({'success': False, 'message': 'Missing user_id.'}), 400
        
    user_id = data['user_id'].strip()
    if not user_id:
        return jsonify({'success': False, 'message': 'User ID cannot be empty.'}), 400
        
    user = database.get_user(user_id)
    return jsonify({
        'success': True,
        'exists': user is not None
    })

@app.route('/api/register', methods=['POST'])
def register_user():
    data = request.get_json()
    if not data:
        return jsonify({'success': False, 'message': 'Missing request body.'}), 400
        
    required_fields = ['user_id', 'phone', 'pin', 'balance', 'account_holder', 'account_number', 'ifsc', 'upi']
    for field in required_fields:
        if field not in data or data[field] is None:
            return jsonify({'success': False, 'message': f'Missing field: {field}.'}), 400
            
    user_id = data['user_id'].strip()
    phone = data['phone'].strip()
    pin = data['pin'].strip()
    account_holder = data['account_holder'].strip()
    account_number = data['account_number'].strip()
    ifsc = data['ifsc'].strip().upper()
    upi = data['upi'].strip()
    
    try:
        balance = float(data['balance'])
    except ValueError:
        return jsonify({'success': False, 'message': 'Invalid deposit amount.'}), 400
        
    if balance <= 0:
        return jsonify({'success': False, 'message': 'Initial deposit must be greater than 0.'}), 400
        
    # Check if user already exists
    if database.get_user(user_id) is not None:
        return jsonify({'success': False, 'message': 'User ID already exists.'}), 400
        
    # Hash the pin using pbkdf2:sha256 or default method
    pin_hash = generate_password_hash(pin)
    
    try:
        database.create_user(
            user_id=user_id,
            phone=phone,
            pin_hash=pin_hash,
            balance=balance,
            account_holder=account_holder,
            account_number=account_number,
            ifsc=ifsc,
            upi=upi
        )
        return jsonify({'success': True, 'message': 'Wallet created successfully!'})
    except Exception as e:
        return jsonify({'success': False, 'message': f'Error registering user: {str(e)}'}), 500

@app.route('/api/verify-pin', methods=['POST'])
def verify_pin():
    data = request.get_json()
    if not data or 'user_id' not in data or 'pin' not in data:
        return jsonify({'success': False, 'message': 'Missing user_id or pin.'}), 400
        
    user_id = data['user_id'].strip()
    pin = data['pin'].strip()
    
    user = database.get_user(user_id)
    if not user:
        return jsonify({'success': False, 'message': 'User not found.'}), 404
        
    if not check_password_hash(user['pin'], pin):
        return jsonify({'success': False, 'message': 'Incorrect PIN. Please try again.'}), 401
        
    # Get transactions
    tx_list = database.get_transactions(user_id)
    
    # Format user data to match frontend JS expectations
    user_data = {
        'user_id': user['user_id'],
        'balance': user['balance'],
        'phone': user['phone'],
        'bank': {
            'accountHolder': user['account_holder'],
            'accountNumber': user['account_number'],
            'ifsc': user['ifsc'],
            'upiId': user['upi']
        },
        'transactions': tx_list
    }
    
    return jsonify({
        'success': True,
        'user': user_data
    })

@app.route('/api/forgot-pin/phone', methods=['POST'])
def forgot_pin_phone():
    data = request.get_json()
    if not data or 'user_id' not in data:
        return jsonify({'success': False, 'message': 'Missing user_id.'}), 400
        
    user_id = data['user_id'].strip()
    user = database.get_user(user_id)
    if not user:
        return jsonify({'success': False, 'message': 'User not found.'}), 404
        
    # Return masked phone (last 4 digits)
    phone_hint = user['phone'][-4:] if len(user['phone']) >= 4 else user['phone']
    return jsonify({
        'success': True,
        'phone_hint': phone_hint
    })

@app.route('/api/forgot-pin/reset', methods=['POST'])
def forgot_pin_reset():
    data = request.get_json()
    if not data or 'user_id' not in data or 'pin' not in data:
        return jsonify({'success': False, 'message': 'Missing user_id or pin.'}), 400
        
    user_id = data['user_id'].strip()
    pin = data['pin'].strip()
    
    if len(pin) != 4 or not pin.isdigit():
        return jsonify({'success': False, 'message': 'PIN must be exactly 4 digits.'}), 400
        
    user = database.get_user(user_id)
    if not user:
        return jsonify({'success': False, 'message': 'User not found.'}), 404
        
    new_pin_hash = generate_password_hash(pin)
    database.update_pin(user_id, new_pin_hash)
    
    return jsonify({
        'success': True,
        'message': 'PIN reset successful.'
    })

@app.route('/api/transaction', methods=['POST'])
def handle_transaction():
    data = request.get_json()
    if not data or 'user_id' not in data or 'type' not in data or 'amount' not in data:
        return jsonify({'success': False, 'message': 'Missing transaction details.'}), 400
        
    user_id = data['user_id'].strip()
    tx_type = data['type'].strip()
    
    try:
        amount = float(data['amount'])
    except ValueError:
        return jsonify({'success': False, 'message': 'Invalid transaction amount.'}), 400
        
    if amount <= 0:
        return jsonify({'success': False, 'message': 'Amount must be greater than zero.'}), 400
        
    if tx_type not in ['deposit', 'withdraw']:
        return jsonify({'success': False, 'message': 'Invalid transaction type.'}), 400
        
    try:
        new_balance = database.execute_transaction(user_id, tx_type, amount)
        tx_list = database.get_transactions(user_id)
        
        return jsonify({
            'success': True,
            'balance': new_balance,
            'transactions': tx_list
        })
    except ValueError as ve:
        return jsonify({'success': False, 'message': str(ve)}), 400
    except Exception as e:
        return jsonify({'success': False, 'message': f'Server error: {str(e)}'}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
