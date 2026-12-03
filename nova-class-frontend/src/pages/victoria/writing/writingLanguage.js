// Coach language (remembered in localStorage) and card scrolling, shared by the 쓰기 클리닉 screens.
export const LANGUAGE_KEY = "topik-tutor-language"; // shared with AI 선생님 so the learner picks once
export const LANGUAGES = [
    { code: "ko", name: "한국어" },
    { code: "en", name: "English" },
    { code: "my", name: "မြန်မာ" },
];
/** The coach language: the one picked here before, else the app language when it is one the coach speaks, else Korean. */
export function readLanguage() {
    try {
        const v = window.localStorage.getItem(LANGUAGE_KEY) || window.localStorage.getItem("nova_lang");
        return v === "en" || v === "my" ? v : "ko";
    }
    catch {
        return "ko";
    }
}
export function storeLanguage(code) {
    try {
        window.localStorage.setItem(LANGUAGE_KEY, code);
    }
    catch {
        // storage blocked
    }
}
/** Bring a freshly generated coach card into view once it has rendered. */
export function scrollToCard(id) {
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
}
