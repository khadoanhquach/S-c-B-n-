const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const STORAGE_KEY = "sac_bank_state_v1";
const SESSION_API_KEY = "sac_bank_gemini_api_key";

const DEFAULT_STATE = {
  owner: "Nguyễn Minh Anh",
  accountNumber: "1900882966",
  balance: 24650000,
  hideBalance: false,
  selectedCategory: "Tất cả",
  searchQuery: "",
  goals: [
    { id: "g1", name: "Quỹ dự phòng khẩn cấp", saved: 8500000, target: 20000000 },
    { id: "g2", name: "Du lịch hè", saved: 3200000, target: 10000000 },
  ],
  transactions: [
    { id: 1, title: "Nhận lương tháng 12", category: "Thu nhập", amount: 18500000, date: "15/12/2026" },
    { id: 2, title: "Thanh toán tiền điện EVN", category: "Hóa đơn", amount: -840000, date: "12/12/2026" },
    { id: 3, title: "Shopee Mall — Đồ gia dụng", category: "Mua sắm", amount: -420000, date: "10/12/2026" },
    { id: 4, title: "Highlands Coffee", category: "Ăn uống", amount: -65000, date: "09/12/2026" },
  ],
  chatHistory: [
    {
      role: "assistant",
      text: "Xin chào! Mình là trợ lý AI của Sắc Bank. Bạn có thể bấm ⚙️ API Key để nhập key Gemini, sau đó hỏi mình về chi tiêu, số dư hoặc quỹ tiết kiệm nhé.",
    },
  ],
};

let state = loadState();
let isSendingChat = false;

// DOM Elements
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

  // Chat
  chatDrawer: document.getElementById("chatDrawer"),
  mobileChatToggleBtn: document.getElementById("mobileChatToggleBtn"),
  closeChatMobileBtn: document.getElementById("closeChatMobileBtn"),
  chatModelBadge: document.getElementById("chatModelBadge"),
  clearChatBtn: document.getElementById("clearChatBtn"),
  chatMessages: document.getElementById("chatMessages"),
  quickPrompts: document.getElementById("quickPrompts"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  sendChatBtn: document.getElementById("sendChatBtn"),

  // API Key Modal
  openKeyModalBtn: document.getElementById("openKeyModalBtn"),
  keyStatusDot: document.getElementById("keyStatusDot"),
  keyModal: document.getElementById("keyModal"),
  closeKeyModalBtn: document.getElementById("closeKeyModalBtn"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  keyModalFeedback: document.getElementById("keyModalFeedback"),
  saveKeyBtn: document.getElementById("saveKeyBtn"),
  removeKeyBtn: document.getElementById("removeKeyBtn"),
};

function formatVND(amount) {
  return `${Math.round(amount).toLocaleString("vi-VN")} ₫`;
}

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.toast.classList.remove("show");
  }, 2400);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    return { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

function getApiKey() {
  return sessionStorage.getItem(SESSION_API_KEY)?.trim() || "";
}

function syncApiKeyUI() {
  const hasKey = Boolean(getApiKey());
  el.keyStatusDot.classList.toggle("connected", hasKey);
  el.apiKeyInput.value = getApiKey();
  el.keyModalFeedback.textContent = hasKey
    ? "Đã lưu API Key trong phiên trình duyệt hiện tại."
    : "Chưa có API Key trong phiên này. Nhập key để trò chuyện với Gemini.";
}

function renderBanking() {
  el.accountNumberText.textContent = state.accountNumber;
  el.balanceDisplay.textContent = state.hideBalance ? "•••••••• ₫" : formatVND(state.balance);

  const income = state.transactions
    .filter((t) => t.amount > 0)
    .reduce((sum, t) => sum + t.amount, 0);
  const expense = state.transactions
    .filter((t) => t.amount < 0)
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);

  el.totalIncomeText.textContent = state.hideBalance ? "••••" : formatVND(income);
  el.totalExpenseText.textContent = state.hideBalance ? "••••" : formatVND(expense);

  renderGoals();
  renderTransactions();
  saveState();
}

function renderGoals() {
  el.goalsGrid.innerHTML = state.goals
    .map((goal) => {
      const pct = Math.min(100, Math.round((goal.saved / goal.target) * 100));
      return `
        <div class="goal-item">
          <div class="goal-top">
            <span>${escapeHTML(goal.name)}</span>
            <span>${pct}%</span>
          </div>
          <div class="goal-sub">
            ${state.hideBalance ? "••••" : formatVND(goal.saved)} / ${formatVND(goal.target)}
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${pct}%"></div>
          </div>
          <button type="button" class="btn btn-outline sm full-width" data-goal-id="${goal.id}">
            + Nạp 500.000 ₫
          </button>
        </div>
      `;
    })
    .join("");
}

function renderTransactions() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.transactions.filter((tx) => {
    const matchCat = state.selectedCategory === "Tất cả" || tx.category === state.selectedCategory;
    const matchText =
      !q ||
      tx.title.toLowerCase().includes(q) ||
      tx.category.toLowerCase().includes(q) ||
      tx.date.includes(q);
    return matchCat && matchText;
  });

  if (!filtered.length) {
    el.transactionList.innerHTML = `<li class="tx-item"><span class="tx-meta">Không có giao dịch phù hợp.</span></li>`;
    return;
  }

  el.transactionList.innerHTML = filtered
    .map((tx) => {
      const isPos = tx.amount > 0;
      const amtText = state.hideBalance
        ? "•••• ₫"
        : `${isPos ? "+" : "-"}${formatVND(Math.abs(tx.amount))}`;
      return `
        <li class="tx-item">
          <div>
            <div class="tx-title">${escapeHTML(tx.title)}</div>
            <div class="tx-meta">${escapeHTML(tx.category)} • ${escapeHTML(tx.date)}</div>
          </div>
          <div class="tx-amount ${isPos ? "positive" : "negative"}">${amtText}</div>
        </li>
      `;
    })
    .join("");
}

function renderChat() {
  el.chatModelBadge.textContent = `Model: ${GEMINI_MODEL}`;
  el.chatMessages.innerHTML = state.chatHistory
    .map((m) => `<div class="msg ${m.role}">${escapeHTML(m.text)}</div>`)
    .join("");
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  saveState();
}

function appendChatMessage(role, text) {
  state.chatHistory.push({ role, text });
  renderChat();
}

function buildSystemInstruction() {
  const snapshot = {
    owner: state.owner,
    balanceVND: state.balance,
    savingsGoals: state.goals,
    recentTransactions: state.transactions.slice(0, 15),
  };

  return [
    "Bạn là trợ lý tài chính cá nhân của ứng dụng ngân hàng số Sắc Bank.",
    "Hãy trả lời ngắn gọn, rõ ràng, thân thiện bằng tiếng Việt.",
    "Tính toán chính xác dựa trên dữ liệu tài khoản được cung cấp dưới đây:",
    JSON.stringify(snapshot),
    "Không bao giờ yêu cầu người dùng cung cấp mật khẩu, mã PIN hoặc mã OTP.",
  ].join("\n");
}

async function sendToGemini(userText) {
  const apiKey = getApiKey();
  if (!apiKey) {
    appendChatMessage(
      "error",
      "Bạn chưa nhập Gemini API Key. Hãy bấm nút '⚙️ API Key' ở thanh trên cùng để dán key của bạn."
    );
    return;
  }

  appendChatMessage("user", userText);
  isSendingChat = true;
  el.sendChatBtn.disabled = true;

  const typingId = `typing-${Date.now()}`;
  const typingEl = document.createElement("div");
  typingEl.id = typingId;
  typingEl.className = "msg assistant";
  typingEl.textContent = "Đang phân tích dữ liệu tài khoản...";
  el.chatMessages.appendChild(typingEl);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

  try {
    const historyContents = state.chatHistory
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-8)
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.text }],
      }));

    const endpoint = `${GEMINI_API_BASE}/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction() }],
        },
        contents: historyContents,
        generationConfig: {
          temperature: 0.4,
        },
      }),
    });

    const data = await res.json();
    document.getElementById(typingId)?.remove();

    if (!res.ok) {
      const errMsg = data?.error?.message || `Lỗi HTTP ${res.status} khi gọi Gemini API.`;
      appendChatMessage("error", `Lỗi Gemini API: ${errMsg}`);
      return;
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text)
        .join("")
        .trim() || "Mình chưa nhận được phản hồi nội dung từ mô hình.";

    appendChatMessage("assistant", reply);
  } catch (err) {
    document.getElementById(typingId)?.remove();
    appendChatMessage("error", `Không thể kết nối tới Gemini API: ${err.message}`);
  } finally {
    isSendingChat = false;
    el.sendChatBtn.disabled = false;
  }
}

function escapeHTML(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// Event Listeners
el.toggleBalanceBtn.addEventListener("click", () => {
  state.hideBalance = !state.hideBalance;
  renderBanking();
});

el.copyAccountBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(state.accountNumber);
    showToast(`Đã sao chép STK ${state.accountNumber}`);
  } catch {
    showToast(`STK của bạn: ${state.accountNumber}`);
  }
});

el.transferForm.addEventListener("submit", (e) => {
  e.preventDefault();
  el.transferError.textContent = "";

  const recipient = el.recipientInput.value.trim();
  const amount = Number(el.amountInput.value);
  const note = el.noteInput.value.trim();

  if (!recipient) {
    el.transferError.textContent = "Vui lòng nhập tên hoặc số tài khoản người nhận.";
    return;
  }
  if (!Number.isFinite(amount) || amount < 1000) {
    el.transferError.textContent = "Số tiền chuyển tối thiểu là 1.000 ₫.";
    return;
  }
  if (amount > state.balance) {
    el.transferError.textContent = "Số dư khả dụng không đủ để thực hiện giao dịch.";
    return;
  }

  state.balance -= amount;
  state.transactions.unshift({
    id: Date.now(),
    title: note ? `CK tới ${recipient}: ${note}` : `Chuyển khoản tới ${recipient}`,
    category: "Chuyển khoản",
    amount: -amount,
    date: new Date().toLocaleDateString("vi-VN"),
  });

  el.transferForm.reset();
  renderBanking();
  showToast(`Đã chuyển ${formatVND(amount)}`);
});

el.goalsGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-goal-id]");
  if (!btn) return;
  const goalId = btn.dataset.goalId;
  const goal = state.goals.find((g) => g.id === goalId);
  const deposit = 500000;

  if (!goal) return;
  if (state.balance < deposit) {
    showToast("Số dư không đủ 500.000 ₫ để nạp quỹ");
    return;
  }

  state.balance -= deposit;
  goal.saved = Math.min(goal.target, goal.saved + deposit);
  state.transactions.unshift({
    id: Date.now(),
    title: `Nạp quỹ "${goal.name}"`,
    category: "Tiết kiệm",
    amount: -deposit,
    date: new Date().toLocaleDateString("vi-VN"),
  });

  renderBanking();
  showToast(`Đã nạp ${formatVND(deposit)} vào ${goal.name}`);
});

el.categoryChips.addEventListener("click", (e) => {
  const chip = e.target.closest("button[data-category]");
  if (!chip) return;
  state.selectedCategory = chip.dataset.category;
  el.categoryChips.querySelectorAll(".chip").forEach((c) => {
    c.classList.toggle("active", c === chip);
  });
  renderTransactions();
  saveState();
});

el.searchTxInput.addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  renderTransactions();
});

el.resetDemoBtn.addEventListener("click", () => {
  state = structuredClone(DEFAULT_STATE);
  renderBanking();
  renderChat();
  showToast("Đã khôi phục dữ liệu mẫu");
});

// Chat Events
el.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (isSendingChat) return;
  const text = el.chatInput.value.trim();
  if (!text) return;
  el.chatInput.value = "";
  sendToGemini(text);
});

el.quickPrompts.addEventListener("click", (e) => {
  const chip = e.target.closest("button[data-prompt]");
  if (!chip || isSendingChat) return;
  sendToGemini(chip.dataset.prompt);
});

el.clearChatBtn.addEventListener("click", () => {
  state.chatHistory = [structuredClone(DEFAULT_STATE.chatHistory[0])];
  renderChat();
  showToast("Đã xóa lịch sử trò chuyện");
});

el.mobileChatToggleBtn.addEventListener("click", () => {
  el.chatDrawer.classList.add("open");
});

el.closeChatMobileBtn.addEventListener("click", () => {
  el.chatDrawer.classList.remove("open");
});

// API Key Modal Events
el.openKeyModalBtn.addEventListener("click", () => {
  syncApiKeyUI();
  el.keyModal.hidden = false;
  el.apiKeyInput.focus();
});

el.closeKeyModalBtn.addEventListener("click", () => {
  el.keyModal.hidden = true;
});

el.keyModal.addEventListener("click", (e) => {
  if (e.target === el.keyModal) el.keyModal.hidden = true;
});

el.saveKeyBtn.addEventListener("click", () => {
  const val = el.apiKeyInput.value.trim();
  if (!val) {
    el.keyModalFeedback.textContent = "Vui lòng nhập API Key hợp lệ.";
    return;
  }
  sessionStorage.setItem(SESSION_API_KEY, val);
  syncApiKeyUI();
  el.keyModal.hidden = true;
  showToast("Đã lưu API Key cho phiên hiện tại");
});

el.removeKeyBtn.addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_API_KEY);
  syncApiKeyUI();
  showToast("Đã xóa API Key khỏi phiên hiện tại");
});

// Initial Render
syncApiKeyUI();
renderBanking();
renderChat();
