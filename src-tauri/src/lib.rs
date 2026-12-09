// 산리오 달고나 — 창 하나에 app/index.html 을 띄운다(게임은 전부 웹 코드).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("산리오 달고나를 시작하지 못했어요");
}
