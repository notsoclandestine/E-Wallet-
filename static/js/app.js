// E-Wallet Client-Side Logic

let currentUserId = null;
let currentTxType = null; // "deposit" or "withdraw"
let currentOtp = null;    // Demo OTP generated for forgot-PIN flow
let currentUserData = null; // Holds profile, bank info, balance, and transaction history

/* ------------------------------------------------------------
   SCREEN NAVIGATION HELPERS
   ------------------------------------------------------------ */
function showScreen(id) {
  ["screen-login", "screen-newuser", "screen-pin", "screen-forgot-pin", "screen-dashboard"].forEach(s => {
    document.getElementById(s).classList.add("hidden");
  });
  document.getElementById(id).classList.remove("hidden");
}

function goToLogin() {
  currentUserId = null;
  currentOtp = null;
  currentUserData = null;
  document.getElementById("input-userid").value = "";
  document.getElementById("login-error").textContent = "";
  showScreen("screen-login");
}

function goToPinScreen() {
  document.getElementById("pin-userid").textContent = currentUserId;
  document.getElementById("input-login-pin").value = "";
  document.getElementById("pin-error").textContent = "";
  showScreen("screen-pin");
}

/* ------------------------------------------------------------
   STEP 1: USER ID ENTRY
   ------------------------------------------------------------ */
function handleLogin() {
  const idInput = document.getElementById("input-userid");
  const errorBox = document.getElementById("login-error");
  const id = idInput.value.trim();

  if (!id) {
    errorBox.textContent = "Please enter a user ID.";
    return;
  }
  errorBox.textContent = "";
  currentUserId = id;

  // Contact backend to check if user exists
  fetch("/api/check-user", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ user_id: id })
  })
  .then(res => res.json())
  .then(data => {
    if (!data.success) {
      errorBox.textContent = data.message || "Failed to check user ID.";
      return;
    }

    if (data.exists) {
      // Existing user -> PIN screen
      goToPinScreen();
    } else {
      // New user -> onboarding screen
      document.getElementById("newuser-id").textContent = id;
      document.getElementById("input-account-holder").value = "";
      document.getElementById("input-account-number").value = "";
      document.getElementById("input-ifsc").value = "";
      document.getElementById("input-upi").value = "";
      document.getElementById("input-phone").value = "";
      document.getElementById("input-new-pin").value = "";
      document.getElementById("input-confirm-pin").value = "";
      document.getElementById("input-initial-deposit").value = "";
      document.getElementById("newuser-error").textContent = "";
      showScreen("screen-newuser");
    }
  })
  .catch(err => {
    console.error(err);
    errorBox.textContent = "Unable to connect to the server. Please try again.";
  });
}

/* ------------------------------------------------------------
   STEP 2: NEW USER - INITIAL DEPOSIT / ONBOARDING
   ------------------------------------------------------------ */
function handleInitialDeposit() {
  const errorBox = document.getElementById("newuser-error");

  const accountHolder = document.getElementById("input-account-holder").value.trim();
  const accountNumber = document.getElementById("input-account-number").value.trim();
  const ifsc = document.getElementById("input-ifsc").value.trim().toUpperCase();
  const upiId = document.getElementById("input-upi").value.trim();
  const phone = document.getElementById("input-phone").value.trim();
  const newPin = document.getElementById("input-new-pin").value.trim();
  const confirmPin = document.getElementById("input-confirm-pin").value.trim();
  const amount = parseFloat(document.getElementById("input-initial-deposit").value);

  // Validations
  if (!accountHolder) {
    errorBox.textContent = "Enter the account holder name.";
    return;
  }
  if (!/^\d{9,18}$/.test(accountNumber)) {
    errorBox.textContent = "Account number should be 9-18 digits.";
    return;
  }
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
    errorBox.textContent = "Enter a valid IFSC code (e.g. SBIN0001234).";
    return;
  }
  if (!/^[\w.\-]+@[\w.\-]+$/.test(upiId)) {
    errorBox.textContent = "Enter a valid UPI ID (e.g. name@bank).";
    return;
  }
  if (!/^\d{10}$/.test(phone)) {
    errorBox.textContent = "Enter a valid 10-digit phone number.";
    return;
  }
  if (!/^\d{4}$/.test(newPin)) {
    errorBox.textContent = "PIN must be exactly 4 digits.";
    return;
  }
  if (newPin !== confirmPin) {
    errorBox.textContent = "PINs do not match.";
    return;
  }
  if (!amount || amount <= 0) {
    errorBox.textContent = "Enter a valid amount to move into your wallet.";
    return;
  }
  errorBox.textContent = "";

  // Call API to create wallet
  fetch("/api/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      user_id: currentUserId,
      phone: phone,
      pin: newPin,
      balance: amount,
      account_holder: accountHolder,
      account_number: accountNumber,
      ifsc: ifsc,
      upi: upiId
    })
  })
  .then(res => res.json())
  .then(data => {
    if (data.success) {
      alert("Wallet Created Successfully!");
      location.reload();
    } else {
      errorBox.textContent = data.message || "Failed to create wallet.";
    }
  })
  .catch(err => {
    console.error(err);
    errorBox.textContent = "Server error. Please try again.";
  });
}

/* ------------------------------------------------------------
   STEP 2b: EXISTING USER - PIN VERIFICATION
   ------------------------------------------------------------ */
function verifyPin() {
  const errorBox = document.getElementById("pin-error");
  const enteredPin = document.getElementById("input-login-pin").value.trim();

  if (!/^\d{4}$/.test(enteredPin)) {
    errorBox.textContent = "PIN must be exactly 4 digits.";
    return;
  }

  fetch("/api/verify-pin", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      user_id: currentUserId,
      pin: enteredPin
    })
  })
  .then(res => {
    if (res.status === 401) {
      throw new Error("Incorrect PIN. Please try again.");
    }
    if (!res.ok) {
      throw new Error("Failed to authenticate.");
    }
    return res.json();
  })
  .then(data => {
    if (data.success) {
      errorBox.textContent = "";
      currentUserData = data.user;
      renderDashboard();
      showScreen("screen-dashboard");
    } else {
      errorBox.textContent = data.message || "Login failed.";
    }
  })
  .catch(err => {
    console.error(err);
    errorBox.textContent = err.message || "Server error. Please try again.";
  });
}

/* ------------------------------------------------------------
   STEP 2c: FORGOT PIN - RESET VIA OTP
   ------------------------------------------------------------ */
function goToForgotPin() {
  const errorBox = document.getElementById("forgot-request-error");
  errorBox.textContent = "";

  fetch("/api/forgot-pin/phone", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ user_id: currentUserId })
  })
  .then(res => res.json())
  .then(data => {
    if (data.success) {
      document.getElementById("forgot-phone-hint").textContent = data.phone_hint;
      document.getElementById("forgot-stage-request").classList.remove("hidden");
      document.getElementById("forgot-stage-verify").classList.add("hidden");
      showScreen("screen-forgot-pin");
    } else {
      errorBox.textContent = data.message || "Failed to fetch hint.";
    }
  })
  .catch(err => {
    console.error(err);
    alert("Server error. Please try again.");
  });
}

function sendOtp() {
  // Demo mode: generate a random 4-digit code and display on screen.
  currentOtp = String(Math.floor(1000 + Math.random() * 9000));

  document.getElementById("otp-demo-display").textContent = currentOtp;
  document.getElementById("input-otp").value = "";
  document.getElementById("input-reset-pin").value = "";
  document.getElementById("input-reset-confirm-pin").value = "";
  document.getElementById("forgot-verify-error").textContent = "";

  document.getElementById("forgot-stage-request").classList.add("hidden");
  document.getElementById("forgot-stage-verify").classList.remove("hidden");
}

function resetPin() {
  const errorBox = document.getElementById("forgot-verify-error");
  const enteredOtp = document.getElementById("input-otp").value.trim();
  const newPin = document.getElementById("input-reset-pin").value.trim();
  const confirmPin = document.getElementById("input-reset-confirm-pin").value.trim();

  if (enteredOtp !== currentOtp) {
    errorBox.textContent = "Incorrect OTP.";
    return;
  }
  if (!/^\d{4}$/.test(newPin)) {
    errorBox.textContent = "PIN must be exactly 4 digits.";
    return;
  }
  if (newPin !== confirmPin) {
    errorBox.textContent = "PINs do not match.";
    return;
  }
  errorBox.textContent = "";

  // Call API to reset the PIN
  fetch("/api/forgot-pin/reset", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      user_id: currentUserId,
      pin: newPin
    })
  })
  .then(res => res.json())
  .then(data => {
    if (data.success) {
      alert("PIN reset successful! Please log in with your new PIN.");
      currentOtp = null;
      goToPinScreen();
    } else {
      errorBox.textContent = data.message || "Failed to reset PIN.";
    }
  })
  .catch(err => {
    console.error(err);
    errorBox.textContent = "Server error. Please try again.";
  });
}

/* ------------------------------------------------------------
   STEP 3: DASHBOARD - DEPOSIT / WITHDRAW
   ------------------------------------------------------------ */
function openTxForm(type) {
  currentTxType = type;
  document.getElementById("tx-form-title").textContent =
    type === "deposit" ? "Deposit money" : "Withdraw money";
  document.getElementById("tx-submit-btn").textContent =
    type === "deposit" ? "Confirm deposit" : "Confirm withdrawal";
  document.getElementById("input-tx-amount").value = "";
  document.getElementById("tx-error").textContent = "";
  document.getElementById("tx-form-card").classList.remove("hidden");
}

function closeTxForm() {
  document.getElementById("tx-form-card").classList.add("hidden");
}

function submitTx() {
  const amountInput = document.getElementById("input-tx-amount");
  const errorBox = document.getElementById("tx-error");
  const amount = parseFloat(amountInput.value);

  if (!amount || amount <= 0) {
    errorBox.textContent = "Enter a valid amount.";
    return;
  }

  if (currentTxType === "withdraw" && amount > currentUserData.balance) {
    errorBox.textContent = "Insufficient balance.";
    return;
  }

  fetch("/api/transaction", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      user_id: currentUserId,
      type: currentTxType,
      amount: amount
    })
  })
  .then(res => res.json())
  .then(data => {
    if (data.success) {
      currentUserData.balance = data.balance;
      currentUserData.transactions = data.transactions;
      closeTxForm();
      renderDashboard();
    } else {
      errorBox.textContent = data.message || "Transaction failed.";
    }
  })
  .catch(err => {
    console.error(err);
    errorBox.textContent = "Server error. Please try again.";
  });
}

/* ------------------------------------------------------------
   DASHBOARD RENDERING
   ------------------------------------------------------------ */
function renderDashboard() {
  if (!currentUserData) return;

  document.getElementById("dash-userid").textContent = currentUserData.user_id;
  document.getElementById("dash-balance").textContent = formatCurrency(currentUserData.balance);

  renderHistory(currentUserData.transactions);
  renderMonthlyExpenses(currentUserData.transactions);
  renderBankSection(currentUserData.bank);
}

/* ------------------------------------------------------------
   LINKED BANK ACCOUNT (read-only)
   ------------------------------------------------------------ */
function renderBankSection(bank) {
  const display = document.getElementById("bank-details-display");

  if (!bank) {
    display.innerHTML = '<div class="empty-note">No bank account linked.</div>';
    return;
  }

  display.innerHTML = `
    <div class="bank-row"><span>Account holder</span><span>${bank.accountHolder}</span></div>
    <div class="bank-row"><span>Account number</span><span>${maskAccountNumber(bank.accountNumber)}</span></div>
    <div class="bank-row"><span>IFSC code</span><span>${bank.ifsc}</span></div>
    <div class="bank-row"><span>UPI ID</span><span>${bank.upiId}</span></div>
  `;
}

function maskAccountNumber(number) {
  if (number.length <= 4) return number;
  return "x".repeat(number.length - 4) + number.slice(-4);
}

function renderHistory(transactions) {
  const box = document.getElementById("tx-history");

  if (!transactions || transactions.length === 0) {
    box.innerHTML = '<div class="empty-note">No transactions yet.</div>';
    return;
  }

  box.innerHTML = transactions.map(tx => {
    const isDeposit = tx.type === "deposit";
    const sign = isDeposit ? "+" : "-";
    const amountClass = isDeposit ? "tx-amount-in" : "tx-amount-out";
    const label = isDeposit ? "Deposit" : "Withdraw";

    return `
      <div class="tx-item">
        <div>
          <div class="tx-type">${label}</div>
          <div class="tx-date">${formatDate(tx.date)}</div>
        </div>
        <div class="${amountClass}">${sign}${formatCurrency(tx.amount)}</div>
      </div>
    `;
  }).join("");
}

function renderMonthlyExpenses(transactions) {
  const box = document.getElementById("monthly-expenses");

  if (!transactions || transactions.length === 0) {
    box.innerHTML = '<div class="empty-note">No expenses recorded yet.</div>';
    return;
  }

  // Group withdrawals by "Month Year"
  const totals = {};
  transactions
    .filter(tx => tx.type === "withdraw")
    .forEach(tx => {
      const d = new Date(tx.date);
      const key = d.toLocaleString("default", { month: "long", year: "numeric" });
      totals[key] = (totals[key] || 0) + tx.amount;
    });

  const keys = Object.keys(totals);

  if (keys.length === 0) {
    box.innerHTML = '<div class="empty-note">No expenses recorded yet.</div>';
    return;
  }

  box.innerHTML = keys.map(month => `
    <div class="month-row">
      <span>${month}</span>
      <span>${formatCurrency(totals[month])}</span>
    </div>
  `).join("");
}

/* ------------------------------------------------------------
   SMALL UTILITIES
   ------------------------------------------------------------ */
function formatCurrency(amount) {
  return "₹" + amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function formatDate(isoString) {
  const d = new Date(isoString);
  return d.toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

/* ------------------------------------------------------------
   EVENT LISTENERS
   ------------------------------------------------------------ */
document.getElementById("input-userid").addEventListener("keydown", e => {
  if (e.key === "Enter") handleLogin();
});
document.getElementById("input-initial-deposit").addEventListener("keydown", e => {
  if (e.key === "Enter") handleInitialDeposit();
});
document.getElementById("input-tx-amount").addEventListener("keydown", e => {
  if (e.key === "Enter") submitTx();
});
document.getElementById("input-upi").addEventListener("keydown", e => {
  if (e.key === "Enter") handleInitialDeposit();
});
document.getElementById("input-login-pin").addEventListener("keydown", e => {
  if (e.key === "Enter") verifyPin();
});
document.getElementById("input-reset-confirm-pin").addEventListener("keydown", e => {
  if (e.key === "Enter") resetPin();
});
