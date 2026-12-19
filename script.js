/* ==========================================================================
   SẮC BANK — VANILLA JS + SUPABASE CLOUD DB + GEMINI AI (gemini-3.5-flash-lite)
   ========================================================================== */

// 1. CẤU HÌNH SUPABASE (Dán Project URL và Anon Public Key từ Supabase vào đây)
const SUPABASE_URL = "YOUR_SUPABASE_PROJECT_URL"; // Ví dụ: "https://xyzcompany.supabase.co"
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY"; // Ví dụ: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
const ACCOUNT_ID = "1900882966";

// 2. CẤU HÌNH GEMINI AI & BỘ NHỚ
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const SESSION_API_KEY = "sac_bank_gemini_api_key";
const LOCAL_STORAGE_KEY = "sac_bank_state_v1";

// Kiểm tra xem đã cấu hình Supabase chưa
const isSupabaseConfigured = () =>
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("YOUR_SUPABASE") &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE");

// Dữ liệu mẫu mặc định
const DEFAULT_STATE = {
  balance: 24650000,
  hideBalance: false,
  selectedCategory: "Tất cả",
  searchQuery: "",
  goals: [
    { id: "g1", name: "Quỹ dự phòng khẩn cấp", current: 15000000, target: 30000000 },
    { id: "g2", name: "Du lịch Đà Lạt cuối năm", current: 4200000, target: 8000000 }
  ],
  transactions: [
    { id: "tx1", title: "Lương tháng 12 — Công ty TechVina", category: "Thu nhập", amount: 22000000, type: "in", date: "15/12/2026" },
    { id: "tx2", title: "Highlands Coffee — Thảo Điền", category: "Ăn uống", amount: 115000, type: "out", date: "16/12/2026" },
    { id: "tx3", title: "Thanh toán tiền điện EVN HCMC", category: "Hóa đơn", amount: 680000, type: "out", date: "17/12/2026" },
    { id: "tx4", title: "Sephora / Mỹ phẩm skincare", category: "Mua sắm", amount: 1450000, type: "out", date: "18/12/2026" },
    { id: "tx5", title: "Trích lập Quỹ dự phòng", category: "Tiết kiệm", amount: 2000000, type: "out", date: "18/12/2026" },
    { id: "tx6", title: "Chuyển khoản cho Lê Hoàng Nam", category: "Chuyển khoản", amount: 450000, type: "out", date: "19/12/2026" }
  ]
};

let appState = structuredClone(DEFAULT_STATE);
let chatHistory = [];

// ==========================================================================
// DOM ELEMENTS
// ==========================================================================
const el = {
  toast: document.getElementById("toast"),
  balanceDisplay: document.getElementById("balanceDisplay"),
  toggleBalanceBtn: document.getElementById("toggleBalanceBtn"),
  accountNumberText: document.getElementById("accountNumberText"),
  copyAccountBtn: document.getElementById("copyAccountBtn"),
  totalIncomeText: document.getElementById("totalIncomeText"),
  totalExpenseText: document.getElementById("totalExpenseText"),
  transferForm: document.getElementById("transferForm"),
  recipientInput: document.getElementById("recipientInput"),
  amountInput: document.getElementById("amountInput"),
  noteInput: document.getElementById("noteInput"),
  transferError: document.getElementById("transferError"),
  goalsGrid: document.getElementById("goalsGrid"),
  searchTxInput: document.getElementById("searchTxInput"),
  categoryChips: document.getElementById("categoryChips"),
  transactionList: document.getElementById("transactionList"),
  resetDemoBtn: document.getElementById("resetDemoBtn"),
  // Chatbot & Modal
  chatDrawer: document.getElementById("chatDrawer"),
  mobileChatToggleBtn: document.getElementById("mobileChatToggleBtn"),
  closeChatMobileBtn: document.getElementById("closeChatMobileBtn"),
  chatMessages: document.getElementById("chatMessages"),
  quickPrompts: document.getElementById("quickPrompts"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  sendChatBtn: document.getElementById("sendChatBtn"),
  clearChatBtn: document.getElementById("clearChatBtn"),
  openKeyModalBtn: document.getElementById("openKeyModalBtn"),
  closeKeyModalBtn: document.getElementById("closeKeyModalBtn"),
  keyModal: document.getElementById("keyModal"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  saveKeyBtn: document.getElementById("saveKeyBtn"),
  removeKeyBtn: document.getElementById("removeKeyBtn"),
  keyModalFeedback: document.getElementById("keyModalFeedback"),
  keyStatusDot: document.getElementById("keyStatusDot")
};

// ==========================================================================
// HELPERS
// ==========================================================================
function formatVND(amount) {
  return new Intl.NumberFormat("vi-VN").format(amount) + " ₫";
}

function getTodayStr() {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2600);
}

// ==========================================================================
// SUPABASE CLOUD SYNC & LOCAL STORAGE FALLBACK
// ==========================================================================
function getSupabaseHeaders() {
  return {
    "Content-Type": "application/json",
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`
  };
}

async function loadStateFromDatabase() {
  // Luôn đọc bản cache local trước để giao diện hiện tức thì
  const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
  if (cached) {
    try {
      appState = { ...structuredClone(DEFAULT_STATE), ...JSON.parse(cached) };
    } catch (_) {}
  }

  if (!isSupabaseConfigured()) {
    renderAll();
    return;
  }

  try {
    const url = `${SUPABASE_URL}/rest/v1/sac_bank_state?account_id=eq.${ACCOUNT_ID}&select=*`;
    const res = await fetch(url, { headers: getSupabaseHeaders() });
    if (!res.ok) throw new Error(`Supabase GET error: ${res.status}`);

    const rows = await res.json();
    if (rows.length > 0) {
      const remote = rows[0];
      appState.balance = Number(remote.balance);
      appState.goals = Array.isArray(remote.goals) ? remote.goals : DEFAULT_STATE.goals;
      appState.transactions = Array.isArray(remote.transactions) ? remote.transactions : DEFAULT_STATE.transactions;
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(appState));
      showToast("☁️ Đã đồng bộ dữ liệu từ Supabase");
    } else {
      // Nếu database chưa có dòng dữ liệu nào cho tài khoản này -> khởi tạo dữ liệu mẫu lên Supabase
      await saveStateToDatabase(true);
    }
  } catch (err) {
    console.warn("Không kết nối được Supabase, đang dùng dữ liệu cục bộ:", err);
    showToast("⚠️ Dùng dữ liệu cục bộ (kiểm tra cấu hình Supabase)");
  }

  renderAll();
}

async function saveStateToDatabase(isInitialSeed = false) {
  // Lưu localStorage ngay lập tức
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(appState));

  if (!isSupabaseConfigured()) return;

  try {
    const url = `${SUPABASE_URL}/rest/v1/sac_bank_state?on_conflict=account_id`;
    const payload = {
      account_id: ACCOUNT_ID,
      balance: appState.balance,
      goals: appState.goals,
      transactions: appState.transactions,
      updated_at: new Date().toISOString()
    };

    const res = await fetch(url, {
      method: "POST",
      headers: {
        ...getSupabaseHeaders(),
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok) throw new Error(`Supabase UPSERT error: ${res.status}`);
    if (isInitialSeed) {
      showToast("☁️ Đã khởi tạo database Sắc Bank trên Supabase");
    }
  } catch (err) {
    console.error("Lỗi lưu lên Supabase:", err);
    showToast("⚠️ Lỗi đồng bộ đám mây Supabase");
  }
}

// ==========================================================================
// RENDERING UI
// ==========================================================================
function renderBalanceAndSummary() {
  el.balanceDisplay.textContent = appState.hideBalance
    ? "•••••••• ₫"
    : formatVND(appState.balance);
  el.toggleBalanceBtn.textContent = appState.hideBalance ? "🙈" : "👁️";

  const totalIncome = appState.transactions
    .filter((t) => t.type === "in")
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = appState.transactions
    .filter((t) => t.type === "out")
    .reduce((sum, t) => sum + t.amount, 0);

  el.totalIncomeText.textContent = formatVND(totalIncome);
  el.totalExpenseText.textContent = formatVND(totalExpense);
}

function renderGoals() {
  el.goalsGrid.innerHTML = "";
  appState.goals.forEach((goal) => {
    const pct = Math.min(100, Math.round((goal.current / goal.target) * 100));
    const card = document.createElement("div");
    card.className = "goal-card";
    card.innerHTML = `
      <div class="goal-top">
        <strong>${goal.name}</strong>
        <span class="goal-pct">${pct}%</span>
      </div>
      <div class="goal-amounts">${formatVND(goal.current)} / ${formatVND(goal.target)}</div>
      <div class="progress-track">
        <div class="progress-fill" style="width: ${pct}%"></div>
      </div>
      <button type="button" class="btn btn-outline sm deposit-goal-btn" data-id="${goal.id}">
        + Nạp 500.000 ₫
      </button>
    `;
    el.goalsGrid.appendChild(card);
  });

  document.querySelectorAll(".deposit-goal-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleDepositGoal(btn.dataset.id, 500000));
  });
}

function renderTransactions() {
  const query = appState.searchQuery.trim().toLowerCase();
  const filtered = appState.transactions.filter((tx) => {
    const matchCat =
      appState.selectedCategory === "Tất cả" || tx.category === appState.selectedCategory;
    const matchText =
      tx.title.toLowerCase().includes(query) || tx.category.toLowerCase().includes(query);
    return matchCat && matchText;
  });

  el.transactionList.innerHTML = "";
  if (filtered.length === 0) {
    el.transactionList.innerHTML = `<li class="empty-tx">Không tìm thấy giao dịch phù hợp.</li>`;
    return;
  }

  filtered.forEach((tx) => {
    const li = document.createElement("li");
    li.className = "tx-item";
    const sign = tx.type === "in" ? "+" : "-";
    const amountClass = tx.type === "in" ? "tx-amount in" : "tx-amount out";
    li.innerHTML = `
      <div class="tx-info">
        <div class="tx-title">${tx.title}</div>
        <div class="tx-meta">
          <span class="tx-badge">${tx.category}</span>
          <span>• ${tx.date}</span>
        </div>
      </div>
      <div class="${amountClass}">${sign}${formatVND(tx.amount)}</div>
    `;
    el.transactionList.appendChild(li);
  });
}

function renderAll() {
  renderBalanceAndSummary();
  renderGoals();
  renderTransactions();
}

// ==========================================================================
// BANKING ACTIONS (ĐỒNG BỘ SUPABASE)
// ==========================================================================
async function handleTransfer(e) {
  e.preventDefault();
  el.transferError.textContent = "";

  const recipient = el.recipientInput.value.trim();
  const amount = Number(el.amountInput.value);
  const note = el.noteInput.value.trim();

  if (!recipient) {
    el.transferError.textContent = "Vui lòng nhập tên hoặc số tài khoản người nhận.";
    return;
  }
  if (!amount || amount < 1000) {
    el.transferError.textContent = "Số tiền chuyển tối thiểu là 1.000 ₫.";
    return;
  }
  if (amount > appState.balance) {
    el.transferError.textContent = "Số dư khả dụng không đủ để thực hiện giao dịch này.";
    return;
  }

  appState.balance -= amount;
  appState.transactions.unshift({
    id: "tx_" + Date.now(),
    title: note ? `CK đến ${recipient} — ${note}` : `Chuyển khoản đến ${recipient}`,
    category: "Chuyển khoản",
    amount,
    type: "out",
    date: getTodayStr()
  });

  el.transferForm.reset();
  renderAll();
  showToast(`Đã chuyển ${formatVND(amount)} thành công!`);
  await saveStateToDatabase();
}

async function handleDepositGoal(goalId, amount) {
  if (appState.balance < amount) {
    showToast("Số dư khả dụng không đủ để nạp vào quỹ!");
    return;
  }
  const goal = appState.goals.find((g) => g.id === goalId);
  if (!goal) return;

  appState.balance -= amount;
  goal.current += amount;
  appState.transactions.unshift({
    id: "tx_" + Date.now(),
    title: `Nạp tiền vào ${goal.name}`,
    category: "Tiết kiệm",
    amount,
    type: "out",
    date: getTodayStr()
  });

  renderAll();
  showToast(`Đã nạp ${formatVND(amount)} vào ${goal.name}`);
  await saveStateToDatabase();
}

async function handleResetDemo() {
  appState = structuredClone(DEFAULT_STATE);
  document.querySelectorAll("#categoryChips .chip").forEach((c) => {
    c.classList.toggle("active", c.dataset.category === "Tất cả");
  });
  el.searchTxInput.value = "";
  renderAll();
  showToast("Đã khôi phục dữ liệu mẫu & đồng bộ database!");
  await saveStateToDatabase();
}

// ==========================================================================
// GEMINI API KEY MANAGEMENT (sessionStorage)
// ==========================================================================
function getApiKey() {
  return sessionStorage.getItem(SESSION_API_KEY) || "";
}

function updateKeyStatusIndicator() {
  const hasKey = Boolean(getApiKey().trim());
  el.keyStatusDot.classList.toggle("connected", hasKey);
}

function openKeyModal() {
  el.apiKeyInput.value = getApiKey();
  el.keyModalFeedback.textContent = getApiKey()
    ? "Đang có API Key hoạt động trong phiên trình duyệt này."
    : "Chưa có API Key. Lấy key miễn phí tại Google AI Studio.";
  el.keyModal.hidden = false;
}

function closeKeyModal() {
  el.keyModal.hidden = true;
}

function saveApiKey() {
  const key = el.apiKeyInput.value.trim();
  if (!key) {
    el.keyModalFeedback.textContent = "Vui lòng dán mã Gemini API Key hợp lệ.";
    return;
  }
  sessionStorage.setItem(SESSION_API_KEY, key);
  updateKeyStatusIndicator();
  closeKeyModal();
  showToast("Đã lưu Gemini API Key vào sessionStorage!");
}

function removeApiKey() {
  sessionStorage.removeItem(SESSION_API_KEY);
  el.apiKeyInput.value = "";
  updateKeyStatusIndicator();
  el.keyModalFeedback.textContent = "Đã xóa API Key khỏi phiên trình duyệt.";
  showToast("Đã xóa API Key");
}

// ==========================================================================
// GEMINI AI CHATBOT (gemini-3.5-flash-lite)
// ==========================================================================
function appendChatBubble(role, text) {
  const div = document.createElement("div");
  div.className = `chat-bubble ${role}`;
  div.textContent = text;
  el.chatMessages.appendChild(div);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  return div;
}

function initWelcomeMessage() {
  el.chatMessages.innerHTML = "";
  chatHistory = [];
  appendChatBubble(
    "ai",
    "Xin chào Minh Anh! Mình là Trợ lý tài chính Sắc Bank. Mình đã nắm được số dư, quỹ tiết kiệm và lịch sử giao dịch của bạn. Hãy bấm ⚙️ API Key ở góc trên để kết nối Gemini rồi đặt câu hỏi nhé!"
  );
}

function buildSystemInstruction() {
  const snapshot = {
    accountNumber: ACCOUNT_ID,
    availableBalanceVND: appState.balance,
    savingsGoals: appState.goals,
    recentTransactions: appState.transactions.slice(0, 10)
  };

  return (
    "Bạn là Trợ lý tài chính cá nhân thông minh của ngân hàng số Sắc Bank. " +
    "Hãy trả lời bằng tiếng Việt thân thiện, súc tích, dễ hiểu, định dạng tiền tệ VND rõ ràng. " +
    "Dưới đây là dữ liệu tài khoản thời gian thực của khách hàng từ cơ sở dữ liệu:\n" +
    JSON.stringify(snapshot, null, 2)
  );
}

async function sendMessageToGemini(userText) {
  const apiKey = getApiKey().trim();
  if (!apiKey) {
    appendChatBubble(
      "ai",
      "⚠️ Bạn chưa nhập Gemini API Key. Hãy bấm nút '⚙️ API Key' trên thanh công cụ để dán key vào trước nhé!"
    );
    openKeyModal();
    return;
  }

  appendChatBubble("user", userText);
  chatHistory.push({ role: "user", parts: [{ text: userText }] });

  const typingBubble = appendChatBubble("ai", "Đang phân tích dữ liệu tài chính...");
  el.sendChatBtn.disabled = true;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction() }]
        },
        contents: chatHistory,
        generationConfig: {
          temperature: 0.6,
          maxOutputTokens: 800
        }
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data?.error?.message || `HTTP ${response.status}`);
    }

    const aiReply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      "Xin lỗi, mình chưa thể tạo câu trả lời lúc này.";

    typingBubble.textContent = aiReply;
    chatHistory.push({ role: "model", parts: [{ text: aiReply }] });
  } catch (err) {
    typingBubble.textContent = `❌ Lỗi kết nối Gemini API: ${err.message}. Vui lòng kiểm tra lại API Key.`;
  } finally {
    el.sendChatBtn.disabled = false;
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  }
}

// ==========================================================================
// EVENT LISTENERS & INIT
// ==========================================================================
el.toggleBalanceBtn.addEventListener("click", () => {
  appState.hideBalance = !appState.hideBalance;
  renderBalanceAndSummary();
});

el.copyAccountBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(ACCOUNT_ID);
    showToast(`Đã sao chép STK: ${ACCOUNT_ID}`);
  } catch (_) {
    showToast(`STK của bạn: ${ACCOUNT_ID}`);
  }
});

el.transferForm.addEventListener("submit", handleTransfer);
el.resetDemoBtn.addEventListener("click", handleResetDemo);

el.searchTxInput.addEventListener("input", (e) => {
  appState.searchQuery = e.target.value;
  renderTransactions();
});

el.categoryChips.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#categoryChips .chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  appState.selectedCategory = chip.dataset.category;
  renderTransactions();
});

// Modal & Mobile Chat Drawer
el.openKeyModalBtn.addEventListener("click", openKeyModal);
el.closeKeyModalBtn.addEventListener("click", closeKeyModal);
el.saveKeyBtn.addEventListener("click", saveApiKey);
el.removeKeyBtn.addEventListener("click", removeApiKey);
el.keyModal.addEventListener("click", (e) => {
  if (e.target === el.keyModal) closeKeyModal();
});

el.mobileChatToggleBtn.addEventListener("click", () => el.chatDrawer.classList.add("open"));
el.closeChatMobileBtn.addEventListener("click", () => el.chatDrawer.classList.remove("open"));
el.clearChatBtn.addEventListener("click", initWelcomeMessage);

el.quickPrompts.addEventListener("click", (e) => {
  const btn = e.target.closest(".prompt-chip");
  if (!btn) return;
  sendMessageToGemini(btn.dataset.prompt);
});

el.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  el.chatInput.value = "";
  sendMessageToGemini(text);
});

// Khởi chạy ứng dụng
updateKeyStatusIndicator();
initWelcomeMessage();
loadStateFromDatabase();
