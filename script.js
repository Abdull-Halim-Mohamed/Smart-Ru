// ======== DOM Elements ========
const container = document.querySelector(".container");
const chatsContainer = document.querySelector(".chats-container");
const promptForm = document.querySelector(".prompt-form");
const promptInput = promptForm.querySelector(".prompt-input");
const fileInput = promptForm.querySelector("#file-input");
const fileUploadWrapper = promptForm.querySelector(".file-upload-wrapper");
const filePreview = fileUploadWrapper.querySelector(".file-preview");

const themeToggler = document.querySelector("#theme-toggle-btn");
const sidebarToggleBtn = document.getElementById("sidebar-toggle");
const sidebar = document.getElementById("sidebar");

const addFileBtn = document.querySelector("#add-file-btn");
const cancelFileBtn = document.querySelector("#cancel-file-btn");
const stopResponseBtn = document.querySelector("#stop-response-btn");
const deleteChatsBtn = document.querySelector("#delete-chats-btn");
const sendPromptBtn = document.querySelector("#send-prompt-btn");

const suggestionsList = document.querySelector(".suggestions");
const headingEl = document.querySelector(".heading");
const subHeadingEl = document.querySelector(".sub-heading");

// ======== API Setup (Smart Rashd - Gemini) ========
const API_KEY = "AIzaSyDcQHIOk2jwPas54TBbwO2CbVSUCJ8BcXY";
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${API_KEY}`;

// ======== State ========
let controller = null;
let chatHistory = []; // { role: "user" | "model", text: "..." }
let userData = {
    message: "",
    file: null, // { name, mimeType, data(base64) }
};

// ======== Helpers: Local Storage ========
const CHAT_HISTORY_KEY = "smartRashdChatHistory";
const THEME_KEY = "themeColor";

function saveChatHistory() {
    try {
        // لا نخزن الملفات في التاريخ لتقليل الحجم
        const minimalHistory = chatHistory.map(msg => ({
            role: msg.role,
            text: msg.text
        }));
        localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(minimalHistory));
    } catch (err) {
        console.error("Error saving chat history:", err);
    }
}

function loadChatHistory() {
    try {
        const stored = localStorage.getItem(CHAT_HISTORY_KEY);
        if (!stored) return;

        const parsed = JSON.parse(stored);
        if (!Array.isArray(parsed)) return;

        chatHistory = parsed;
        chatsContainer.innerHTML = "";

        chatHistory.forEach(msg => {
            appendMessage(msg.role, msg.text);
        });

        if (chatHistory.length > 0) {
            document.body.classList.add("chats-active");
            if (suggestionsList) suggestionsList.style.display = "none";
        }
    } catch (err) {
        console.error("Error loading chat history:", err);
    }
}

function clearChatHistory() {
    chatHistory = [];
    localStorage.removeItem(CHAT_HISTORY_KEY);
}

// ======== Helpers: Message Rendering ========
function createMessageElement(role, text) {
    const chatDiv = document.createElement("div");
    chatDiv.classList.add("chat");
    chatDiv.classList.add(role === "user" ? "outgoing" : "incoming");

    const iconDiv = document.createElement("div");
    iconDiv.classList.add("message-icon");
    iconDiv.textContent = role === "user" ? "U" : "S"; // U = User, S = Smart Rashd

    const bubbleDiv = document.createElement("div");
    bubbleDiv.classList.add("message-bubble");

    const textDiv = document.createElement("div");
    textDiv.classList.add("message-text");
    textDiv.textContent = text || "";

    bubbleDiv.appendChild(textDiv);

    chatDiv.appendChild(iconDiv);
    chatDiv.appendChild(bubbleDiv);

    chatsContainer.appendChild(chatDiv);

    scrollToBottom();

    return { chatDiv, textDiv };
}

function appendMessage(role, text) {
    const { chatDiv, textDiv } = createMessageElement(role, text);
    return { chatDiv, textDiv };
}

function scrollToBottom() {
    // تمرير ناعم لأسفل المحادثة
    requestAnimationFrame(() => {
        container.scrollTop = container.scrollHeight;
        window.scrollTo({
            top: document.body.scrollHeight,
            behavior: "smooth"
        });
    });
}

// ======== Typing Effect ========
function typeText(element, text) {
    element.textContent = "";
    let index = 0;
    const interval = 12; // ms

    return new Promise(resolve => {
        const timer = setInterval(() => {
            if (index >= text.length) {
                clearInterval(timer);
                resolve();
                return;
            }
            element.textContent += text.charAt(index);
            index++;
        }, interval);
    });
}

// ======== Gemini API Call ========
async function generateResponse(botMsgElement) {
    const textElement = botMsgElement.querySelector(".message-text");

    // إعداد AbortController لإيقاف الطلب عند الحاجة
    controller = new AbortController();

    try {
        const contents = [];

        // التاريخ السابق كنص فقط
        chatHistory.forEach(msg => {
            contents.push({
                role: msg.role === "user" ? "user" : "model",
                parts: [{ text: msg.text }]
            });
        });

        // رسالة المستخدم الحالية
        const userParts = [
            {
                text: userData.message
            }
        ];

        // إذا كان هناك ملف مرفق
        if (userData.file && userData.file.data) {
            userParts.push({
                inline_data: {
                    mime_type: userData.file.mimeType || "application/octet-stream",
                    data: userData.file.data
                }
            });
        }

        contents.push({
            role: "user",
            parts: userParts
        });

        const response = await fetch(API_URL, {
            method: "POST",
            signal: controller.signal,
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ contents })
        });

        if (!response.ok) {
            const errorText = await response.text().catch(() => "");
            throw new Error(
                `Server error (${response.status}): ${errorText || response.statusText}`
            );
        }

        const data = await response.json();

        const candidate = data.candidates && data.candidates[0];
        let replyText = "";

        if (candidate && candidate.content && Array.isArray(candidate.content.parts)) {
            replyText = candidate.content.parts
                .map(part => part.text || "")
                .join("")
                .trim();
        }

        if (!replyText) {
            replyText = "I could not generate a response. Please try again.";
        }

        botMsgElement.classList.remove("loading");
        await typeText(textElement, replyText);

        // حفظ في التاريخ
        chatHistory.push({ role: "model", text: replyText });
        saveChatHistory();

        document.body.classList.remove("bot-responding");
        userData.message = "";
        userData.file = null;
        fileUploadWrapper.classList.remove("has-file");
        if (filePreview) filePreview.src = "";

        controller = null;
    } catch (error) {
        console.error("Error generating response:", error);
        botMsgElement.classList.remove("loading");

        textElement.style.color = "#ef4444";
        textElement.textContent =
            error.name === "AbortError"
                ? "Response generation stopped."
                : "An error occurred while contacting Smart Rashd. Please try again.";

        document.body.classList.remove("bot-responding");
        controller = null;
    } finally {
        scrollToBottom();
    }
}

// ======== Form Submit ========
function handleFormSubmit(event) {
    event.preventDefault();

    const userMessage = promptInput.value.trim();
    if (!userMessage || document.body.classList.contains("bot-responding")) return;

    // إخفاء الاقتراحات عند أول رسالة
    if (suggestionsList) suggestionsList.style.display = "none";

    document.body.classList.add("bot-responding", "chats-active");

    // تفريغ حقل الإدخال
    promptInput.value = "";
    userData.message = userMessage;

    // أضف رسالة المستخدم
    const { chatDiv: userChat } = appendMessage("user", userMessage);

    // إضافة وصف بسيط للملف (اختياري) داخل رسالة المستخدم
    if (userData.file && userData.file.name) {
        const fileBadge = document.createElement("div");
        fileBadge.style.marginTop = "4px";
        fileBadge.style.fontSize = "11px";
        fileBadge.style.opacity = "0.8";
        fileBadge.textContent = `Attached: ${userData.file.name}`;
        userChat.querySelector(".message-bubble").appendChild(fileBadge);
    }

    // حفظ في التاريخ (نص فقط)
    chatHistory.push({ role: "user", text: userMessage });
    saveChatHistory();

    // أضف رسالة البوت الفارغة مع حالة loading
    const { chatDiv: botChat } = appendMessage("model", "");
    botChat.classList.add("loading");

    // طلب الرد من Gemini
    generateResponse(botChat);
}

// ======== File Upload Handling ========
function handleFileChange(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = e => {
        const result = e.target.result; // data:xxxx;base64,....
        const [meta, base64Data] = result.split(",");

        userData.file = {
            name: file.name,
            mimeType: file.type || "application/octet-stream",
            data: base64Data || ""
        };

        // إذا كان صورة، اعرض معاينة
        if (file.type && file.type.startsWith("image/")) {
            if (filePreview) {
                filePreview.src = result;
            }
        } else {
            // غير صورة: نستعمل نفس الصورة الصغيرة الافتراضية ولا نغيّر src
            if (filePreview) {
                // يمكن تركها كما هي، أو وضع أي شكل بسيط
            }
        }

        fileUploadWrapper.classList.add("has-file");
    };

    reader.readAsDataURL(file);
}

function resetFileState() {
    userData.file = null;
    if (fileInput) fileInput.value = "";
    if (filePreview) filePreview.src = "";
    fileUploadWrapper.classList.remove("has-file");
}

// ======== Theme Handling ========
function initTheme() {
    const savedTheme = localStorage.getItem(THEME_KEY);
    const isLight = savedTheme === "light_mode";

    if (isLight) {
        document.body.classList.add("light-theme");
        themeToggler.textContent = "dark_mode";
    } else {
        document.body.classList.remove("light-theme");
        themeToggler.textContent = "light_mode";
    }
}

function toggleTheme() {
    const isNowLight = document.body.classList.toggle("light-theme");
    if (isNowLight) {
        themeToggler.textContent = "dark_mode";
        localStorage.setItem(THEME_KEY, "light_mode");
    } else {
        themeToggler.textContent = "light_mode";
        localStorage.setItem(THEME_KEY, "dark_mode");
    }
}

// ======== Sidebar Handling ========
function initSidebar() {
    // زر فتح/إغلاق الشريط الجانبي (في الموبايل أساسًا)
    sidebarToggleBtn.addEventListener("click", () => {
        sidebar.classList.toggle("open");
    });

    // إغلاق الشريط عند الضغط خارجًا (للموبايل)
    document.addEventListener("click", event => {
        const clickedInsideSidebar = sidebar.contains(event.target);
        const clickedToggle = event.target === sidebarToggleBtn;

        if (!clickedInsideSidebar && !clickedToggle) {
            sidebar.classList.remove("open");
        }
    });

    // التعامل مع العناصر داخل الشريط
    document.querySelectorAll(".sidebar-item").forEach(item => {
        item.addEventListener("click", () => {
            const option = item.getAttribute("data-option");

            switch (option) {
                case "new-chat":
                    headingEl.textContent = "New Chat - Smart Rashd";
                    subHeadingEl.textContent = "Start a fresh conversation with your AI assistant.";
                    chatsContainer.innerHTML = "";
                    clearChatHistory();
                    document.body.classList.remove("chats-active");
                    resetFileState();
                    if (suggestionsList) suggestionsList.style.display = "grid";
                    break;

                case "search-history":
                    headingEl.textContent = "Search History";
                    subHeadingEl.textContent = "Review and reuse your previous chats with Smart Rashd.";
                    chatsContainer.innerHTML = "";
                    loadChatHistory();
                    break;

                case "documents":
                    headingEl.textContent = "Documents";
                    subHeadingEl.textContent =
                        "Manage documents you discuss with Smart Rashd.";
                    break;

                case "ideas":
                    headingEl.textContent = "Ideas";
                    subHeadingEl.textContent =
                        "Capture and refine your ideas with Smart Rashd.";
                    break;

                case "settings":
                    headingEl.textContent = "Settings";
                    subHeadingEl.textContent =
                        "Customize your Smart Rashd experience.";
                    break;

                default:
                    headingEl.textContent = "Smart Rashd";
                    subHeadingEl.textContent = "How can I help you today?";
            }

            // إغلاق الشريط في الموبايل بعد الاختيار
            sidebar.classList.remove("open");
        });
    });
}

// ======== Suggestions Handling ========
function initSuggestions() {
    if (!suggestionsList) return;

    suggestionsList.querySelectorAll(".suggestions-item").forEach(item => {
        item.addEventListener("click", () => {
            const textEl = item.querySelector(".text");
            if (!textEl) return;

            const suggestion = textEl.textContent.trim();
            if (!suggestion) return;

            promptInput.value = suggestion;
            // نرسل الطلب كأن المستخدم كتبها
            promptForm.dispatchEvent(new Event("submit", { cancelable: true }));
        });
    });
}

// ======== Event Listeners ========
document.addEventListener("DOMContentLoaded", () => {
    // تهيئة الثيم
    initTheme();

    // تحميل التاريخ من التخزين
    loadChatHistory();

    // Sidebar & Suggestions
    initSidebar();
    initSuggestions();

    // إرسال النموذج
    promptForm.addEventListener("submit", handleFormSubmit);

    // ملف
    addFileBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", handleFileChange);
    cancelFileBtn.addEventListener("click", resetFileState);

    // زر إيقاف الرد
    stopResponseBtn.addEventListener("click", () => {
        if (controller) {
            controller.abort();
        }
    });

    // زر تغيير الثيم
    themeToggler.addEventListener("click", toggleTheme);

    // زر حذف كل المحادثات
    deleteChatsBtn.addEventListener("click", () => {
        if (!confirm("Delete all chats?")) return;
        clearChatHistory();
        chatsContainer.innerHTML = "";
        document.body.classList.remove("bot-responding", "chats-active");
        if (suggestionsList) suggestionsList.style.display = "grid";
    });

    // زر الإرسال (إن أحببت دعمه يدويًا أيضًا، لكن هو already submit)
    sendPromptBtn.addEventListener("click", () => {
        // سيُعامل كـ submit بحكم نوع الزر الافتراضي، لكن نضمن
        promptForm.dispatchEvent(new Event("submit", { cancelable: true }));
    });
});