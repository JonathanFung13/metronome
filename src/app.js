(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const bpm = $('bpm'), slider = $('bpmSlider'), meter = $('meter'), mode = $('mode'), subdivision = $('subdivision'), accent = $('accent'), flash = $('flash'), volume = $('volume'), beats = $('beats'), arm = $('arm'), pendulum = $('pendulum'), status = $('status');
    const KEY = 'offline-metronome-practice-v3';
    const presets = [['Largo', 'Very slow', 50, '40–60'], ['Lento', 'Slow', 54, '45–60'], ['Adagio', 'Slow and relaxed', 66, '55–76'], ['Andante', 'Walking pace', 92, '76–108'], ['Moderato', 'Moderate', 112, '108–120'], ['Allegretto', 'Moderately fast', 116, '112–120'], ['Allegro', 'Fast and lively', 138, '120–156'], ['Vivace', 'Lively and fast', 168, '156–176'], ['Presto', 'Very fast', 184, '168–200'], ['Prestissimo', 'Extremely fast', 208, '200+']];
    const systemTheme = matchMedia('(prefers-color-scheme: dark)');
    let theme = 'system';
    function applyTheme(value) {
        theme = ['light', 'dark', 'system'].includes(value) ? value : 'system';
        const effective = theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme;
        document.documentElement.dataset.theme = effective;
        document.querySelector('meta[name="theme-color"]').content = effective === 'light' ? '#f7f9fc' : '#101827';
        $('themeChoice').value = theme;
    }
    const onSystemChange = () => { if (theme === 'system')
        applyTheme('system'); };
    if (systemTheme.addEventListener)
        systemTheme.addEventListener('change', onSystemChange);
    else
        systemTheme.addListener(onSystemChange);
    function updateMark() { const n = tempo(); $('tempoMark').textContent = (n < 40 ? 'Grave' : presets.reduce((a, b) => Math.abs(b[2] - n) < Math.abs(a[2] - n) ? b : a)[0]); }

    function openPresets(open) {
        const dialog = $('presetDialog');

        if (open && !dialog.open) {
            dialog.showModal();
        } else if (!open && dialog.open) {
            dialog.close();
        }
    }

    for (const [name, meaning, value, range] of presets) {
        const button = document.createElement('button');
        button.type = 'button';
        const info = document.createElement('span');
        info.textContent = name;
        const detail = document.createElement('small');
        detail.textContent = meaning + ' · ' + range + ' BPM';
        info.append(detail);
        const num = document.createElement('strong');
        num.textContent = value;
        button.append(info, num);
        button.onclick = () => { setTempo(value); openPresets(false); };
        $('presetList').append(button);
    }

    $('presetToggle').onclick = () => openPresets(true);
    $('presetClose').onclick = () => openPresets(false);

    $('presetDialog').addEventListener('click', e => {
        if (e.target === $('presetDialog')) {
            openPresets(false);
        }
    });

    $('themeChoice').onchange = () => { applyTheme($('themeChoice').value); save(); };
    const settings = $('settings');
    for (const id of ['settingsOpen', 'practiceSettings']) $(id).onclick = () => settings.showModal();
    for (const id of ['settingsClose', 'settingsDone']) $(id).onclick = () => settings.close();
    let audio = null, running = false, interval = null, nextTime = 0, beat = 0, sub = 0, run = 0, pendulumSide = -1, flashTimer = null, tapTimes = [], pending = new Set();
    const clamp = x => Math.min(300, Math.max(30, Math.round(Number(x) || 100)));
    const tempo = () => clamp(bpm.value);
    function save() { try {
        localStorage.setItem(KEY, JSON.stringify({ bpm: tempo(), meter: meter.value, mode: mode.value, subdivision: subdivision.value, accent: accent.checked, flash: flash.checked, volume: volume.value, theme, tickSound: $('tickSound').value, tickDuration: $('tickDuration').value, showPendulum: $('showPendulum').checked, keepAwake: $('keepAwake').checked }));
    }
    catch (e) { } }
    function load() { applyTheme('system'); try {
        const x = JSON.parse(localStorage.getItem(KEY) || '{}');
        applyTheme(x.theme);
        for (const id of ['meter', 'mode', 'subdivision', 'tickSound', 'tickDuration']) {
            if (x[id] !== undefined && [...$(id).options].some(o => o.value === String(x[id])))
                $(id).value = x[id];
        }
        if (x.bpm !== undefined)
            bpm.value = clamp(x.bpm);
        if (x.volume !== undefined)
            volume.value = Math.max(0, Math.min(100, Number(x.volume) || 0));
        for (const id of ['accent', 'flash', 'showPendulum', 'keepAwake'])
            if (typeof x[id] === 'boolean')
                $(id).checked = x[id];
    }
    catch (e) { } slider.value = bpm.value; $('practiceBpm').textContent = tempo(); $('volumeValue').textContent = volume.value + '%'; updateMark(); }
    function draw() { beats.replaceChildren(); for (let i = 0; i < Number(meter.value); i++) {
        const el = document.createElement('div');
        el.className = 'beat' + (i === 0 ? ' first' : '');
        el.textContent = String(i + 1);
        beats.appendChild(el);
    } }
    function clearVisual() { clearTimeout(flashTimer); for (const el of beats.children)
        el.classList.remove('current'); }
    function showBeat(i) { clearVisual(); if (flash.checked) {
        const el = beats.children[i];
        if (el)
            el.classList.add('current');
        flashTimer = setTimeout(clearVisual, Math.min(220, 60000 / tempo() * .43));
    } pendulumSide *= -1; arm.style.transitionDuration = (60 / tempo() * .92) + 's'; arm.style.transform = 'translateX(-50%) rotate(' + (pendulumSide * 29) + 'deg)'; }
    const voices = {
        soft: { wave: 'sine', pitch: 0.8, sweep: 0.8 },
        classic: { wave: 'sine', pitch: 1, sweep: 0.6 },
        sharp: { wave: 'square', pitch: 1.15, sweep: 0.8 },
        wood: { wave: 'triangle', pitch: 0.7, sweep: 0.45 },
        loud: {
            wave: 'square',
            pitch: 1.3,
            sweep: 0.85,
            hold: 0.40,
            gains: [0.75, 0.92, 0.98]
        },
    };
    const activeTicks = new Set();
    function soundAt(time, kind) {
        if (!audio || Number(volume.value) === 0) return;

        const voice = voices[$('tickSound').value] || voices.classic;

        const duration = Math.min(
            Number($('tickDuration').value) / 1000,
            60 / tempo() / Number(subdivision.value) * 0.85
        );

        const osc = audio.createOscillator();
        const gain = audio.createGain();

        osc.type = voice.wave;

        const hz = (kind === 2 ? 1450 : kind === 1 ? 960 : 700)
            * voice.pitch;

        const gains = voice.gains || [0.50, 0.80, 0.95];
        const level = Number(volume.value) / 100 * gains[kind];

        const attack = Math.min(0.003, duration / 4);
        const hold = Math.max(attack, duration * (voice.hold || 0));
        const peak = Math.max(0.0002, level);

        osc.frequency.setValueAtTime(hz, time);
        osc.frequency.exponentialRampToValueAtTime(
            hz * voice.sweep,
            time + duration * 0.7
        );

        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(peak, time + attack);

        if (hold > attack) {
            gain.gain.setValueAtTime(peak, time + hold);
        }

        gain.gain.exponentialRampToValueAtTime(
            0.0001,
            time + duration
        );

        gain.gain.linearRampToValueAtTime(
            0,
            time + duration + 0.001
        );

        osc.connect(gain);
        gain.connect(audio.destination);

        activeTicks.add(osc);

        osc.onended = () => {
            activeTicks.delete(osc);
            osc.disconnect();
            gain.disconnect();
        };

        osc.start(time);
        osc.stop(time + duration + 0.001);
    }
    async function initAudio() {
        try { if ('audioSession' in navigator) navigator.audioSession.type = 'playback'; } catch (e) {}
        if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
        await audio.resume();
    }
    let lastPreview = -Infinity;
    $('previewSound').onclick = async () => {
        if (running) { $('previewStatus').textContent = 'Listen to the running metronome to preview changes.'; return; }
        if (Number(volume.value) === 0) { $('previewStatus').textContent = 'Increase volume on the main screen first.'; return; }
        if (performance.now() - lastPreview < 300) return;
        lastPreview = performance.now();
        try { await initAudio(); if (!running) soundAt(audio.currentTime + 0.015, 1); $('previewStatus').textContent = 'Previewing selected tick.'; }
        catch (e) { $('previewStatus').textContent = 'Audio preview unavailable.'; }
    };
    let wakeLock = null, wakePending = false;
    async function syncWakeLock() {
        const wanted = () => running && $('keepAwake').checked && !document.hidden;
        if (!wanted()) { if (wakeLock) { const lock = wakeLock; wakeLock = null; await lock.release().catch(() => {}); } return; }
        if (!navigator.wakeLock) { $('wakeStatus').textContent = 'Screen wake lock is unavailable in this browser.'; return; }
        if (wakeLock || wakePending) return;
        wakePending = true;
        try {
            const lock = await navigator.wakeLock.request('screen');
            if (!wanted()) { await lock.release(); return; }
            wakeLock = lock;
            lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
            $('wakeStatus').textContent = 'Screen stays awake while playing.';
        } catch (e) { $('wakeStatus').textContent = 'Could not keep screen awake.'; }
        finally { wakePending = false; }
    }
    function queueVisual(callback, delay) {
        const timer = setTimeout(() => { pending.delete(timer); callback(); }, delay);
        pending.add(timer);
    }
    function schedule(t, i, j, id) {
        const first = (i === 0 && accent.checked && Number(meter.value) > 1);
        if (['sound', 'both'].includes(mode.value))
            soundAt(t, j === 0 ? (first ? 2 : 1) : 0);
        const delay = Math.max(0, (t - audio.currentTime) * 1000);
        if (j === 0)
            queueVisual(() => { if (running && run === id)
                showBeat(i); }, delay);
        if (['vibrate', 'both'].includes(mode.value) && navigator.vibrate && j === 0)
            queueVisual(() => { if (running && run === id)
                navigator.vibrate(first ? 90 : 55); }, delay);
    }
    function scheduler() { if (!audio || !running)
        return; const id = run, n = Number(subdivision.value), dur = 60 / tempo() / n; while (running && nextTime < audio.currentTime + .13) {
        schedule(nextTime, beat, sub, id);
        nextTime += dur;
        sub++;
        if (sub >= n) {
            sub = 0;
            beat = (beat + 1) % Number(meter.value);
        }
    } }
    function setStatus() { status.textContent = running ? 'Playing · ' + tempo() + ' BPM' : 'Stopped'; }
    function updateButtons() { $('start').textContent = $('practiceStart').textContent = running ? '■ Stop' : '▶ Start'; $('start').classList.toggle('running', running); $('practiceStart').classList.toggle('running', running); }
    let starting = false;
    async function begin() { if (running || starting)
        return; starting = true; try {
        await initAudio();
    }
    catch (e) {
        starting = false; status.textContent = 'Audio timing unavailable in this browser';
        return;
    } starting = false; running = true; syncWakeLock(); run++; beat = 0; sub = 0; pendulumSide = -1; nextTime = audio.currentTime + .08; pendulum.classList.remove('off'); arm.style.transition = 'none'; arm.style.transform = 'translateX(-50%) rotate(-29deg)'; void arm.offsetWidth; arm.style.transition = 'transform .5s ease-in-out'; draw(); updateButtons(); scheduler(); interval = setInterval(scheduler, 25); setStatus(); if (['vibrate', 'both'].includes(mode.value) && !navigator.vibrate)
        status.textContent = 'Vibration unavailable in this browser'; }
    function stop() { running = false; syncWakeLock(); for (const tick of activeTicks) { try { tick.stop(); } catch (e) {} } run++; clearInterval(interval); interval = null; for (const id of pending)
        clearTimeout(id); pending = new Set(); clearVisual(); navigator.vibrate?.(0); pendulum.classList.add('off'); arm.style.transform = 'translateX(-50%) rotate(0deg)'; updateButtons(); setStatus(); }
    function restart() { if (running) {
        stop();
        begin();
    } }
    function setTempo(value) { bpm.value = clamp(value); slider.value = bpm.value; $('practiceBpm').textContent = tempo(); updateMark(); save(); restart(); }
    function tap() { const now = performance.now(); if (tapTimes.length && now - tapTimes.at(-1) > 2200)
        tapTimes = []; tapTimes.push(now); if (tapTimes.length > 6)
        tapTimes.shift(); if (tapTimes.length > 1) {
        const diffs = tapTimes.slice(1).map((x, i) => x - tapTimes[i]);
        setTempo(60000 / (diffs.reduce((a, b) => a + b, 0) / diffs.length));
        status.textContent = 'Tap tempo: ' + tempo() + ' BPM';
    }
    else
        status.textContent = 'Tap again to set tempo'; }
    $('minus').onclick = () => setTempo(tempo() - 1);
    $('plus').onclick = () => setTempo(tempo() + 1);
    $('minus5').onclick = () => setTempo(tempo() - 5);
    $('plus5').onclick = () => setTempo(tempo() + 5);
    slider.oninput = () => setTempo(slider.value);
    bpm.onchange = () => setTempo(bpm.value);
    bpm.onkeydown = e => { if (e.key === 'Enter') {
        bpm.blur();
        setTempo(bpm.value);
    } };
    for (const id of ['meter', 'subdivision'])
        $(id).onchange = () => { save(); draw(); restart(); };
    for (const id of ['mode', 'accent', 'tickSound', 'tickDuration']) $(id).onchange = () => { save(); setStatus(); };
    $('showPendulum').onchange = () => { pendulum.hidden = !$('showPendulum').checked; save(); };
    $('keepAwake').onchange = () => { save(); syncWakeLock(); };
    document.addEventListener('visibilitychange', syncWakeLock);
    flash.onchange = () => { save(); if (!flash.checked)
        clearVisual(); };
    volume.oninput = () => { $('volumeValue').textContent = volume.value + '%'; save(); };
    $('start').onclick = $('practiceStart').onclick = () => running ? stop() : begin();
    $('tap').onclick = $('practiceTap').onclick = tap;
    async function enterPractice() { document.body.classList.add('practice'); try {
        if (document.documentElement.requestFullscreen)
            await document.documentElement.requestFullscreen();
    }
    catch (e) { /* still show practice layout */ } }
    async function exitPractice() { document.body.classList.remove('practice'); try {
        if (document.fullscreenElement && document.exitFullscreen)
            await document.exitFullscreen();
    }
    catch (e) { } }
    $('enterPractice').onclick = enterPractice;
    $('exitPractice').onclick = exitPractice;
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('practice')) { /* leave practice layout available even if fullscreen exits */ } });
    document.addEventListener('visibilitychange', () => { if (document.hidden && running)
        status.textContent = 'Keep the screen on: background operation may pause'; });
    load();
    pendulum.hidden = !$('showPendulum').checked;
    if (!navigator.wakeLock) $('wakeStatus').textContent = 'Screen wake lock is unavailable in this browser.';
    draw();
    pendulum.classList.add('off');
    let installPrompt = null;
    const installButton = $('installApp'), installHelp = $('installHelp');
    const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    function updateInstall() { installButton.hidden = standalone() || !['https:', 'http:'].includes(location.protocol); }
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; updateInstall(); });
    window.addEventListener('appinstalled', () => { installPrompt = null; installButton.hidden = true; installHelp.hidden = true; });
    installButton.onclick = async () => { if (installPrompt) {
        const prompt = installPrompt;
        installPrompt = null;
        try {
            await prompt.prompt();
            await prompt.userChoice;
        }
        catch (e) { }
        updateInstall();
        return;
    } installHelp.textContent = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'In Safari, tap Share → Add to Home Screen. Enable Open as Web App if shown.' : 'Open your browser menu and choose Install app or Add to Home screen, if available.'; installHelp.hidden = !installHelp.hidden; };
    updateInstall();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1'))
        navigator.serviceWorker.register('./sw.js').catch(e => console.warn('Offline setup failed', e));
})();
