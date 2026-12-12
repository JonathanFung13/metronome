try {
    const t = JSON.parse(localStorage.getItem('offline-metronome-practice-v3') || '{}').theme;
    document.documentElement.dataset.theme = ['light', 'dark'].includes(t) ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
catch (e) {
    document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
