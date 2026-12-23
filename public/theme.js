// ปุ่มสลับธีม ใช้ร่วมกันทั้งหน้าผู้ใช้และหน้าผู้ดูแล
(() => {
    const THEMES = { light: 'bx bx-sun', dark: 'bx bx-moon', pink: 'bx bx-heart' };
    const names = Object.keys(THEMES);
    const button = document.getElementById('globalThemeToggle');
    let current = localStorage.getItem('wifi_theme');
    if (!THEMES[current]) current = 'light';

    function apply() {
        document.body.dataset.theme = current;
        button.querySelector('i').className = THEMES[current];
        localStorage.setItem('wifi_theme', current);
    }
    button.addEventListener('click', () => {
        current = names[(names.indexOf(current) + 1) % names.length];
        apply();
    });
    apply();
})();
