import * as THREE from 'three';
import type { RadioLine } from '../audio/radio';
import { LANGS, lang, run, setLang, syllables, t, type Cause, type Key, type Lang } from './i18n';
import './style.css';

const el = (cls: string, html = '', tag = 'div') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.innerHTML = html;
  return e;
};
const keys = () =>
  `<ul class="keys">${(
    [
      ['W A S D', 'c_move'],
      [t('k_mouse'), 'c_look'],
      ['Shift', 'c_sprint'],
      ['C', 'c_crouch'],
      ['Space', 'c_dive'],
      ['E', 'c_use'],
      [t('k_left'), 'c_fire'],
      ['Esc', 'c_pause'],
    ] as const
  )
    .map(([k, does]) => `<li><kbd>${k}</kbd>${t(does)}</li>`)
    .join('')}</ul>`;
export type Quality = 'auto' | 'high' | 'medium' | 'low';
export interface Settings {
  quality: Quality;
  volume: number;
  sens: number;
  /** Lifts the shadows; 1 is the film's own look. */
  bright: number;
  radio: boolean;
  lang: Lang;
}

/** All interface: in-mission readouts, radio lines and menus. */
export class Hud {
  private hud = el('hud');
  private obj = el('obj', '<b></b><span></span>');
  private radioEl = el('radio');
  private cover = el(
    'cover',
    '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9.500-4.500-1.500-8-4.500-8-9.500V6z"/></svg><span></span>',
  );
  private hp = el('bar', '<div></div>');
  private st = el('bar', '<div></div>');
  private warn = el('warn', '<span></span><div class="bar"><div></div></div>');
  private promptEl = el('prompt', '<span></span><div class="bar"><div></div></div>');
  private mark = el('mark', '<svg viewBox="0 0 16 16"><path d="M8 15L1 4h14z"/></svg><span></span>');
  private sight = el(
    'sight',
    '<svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="54"/><circle class="arc" cx="64" cy="64" r="54" pathLength="100" stroke-dasharray="0 100"/><path d="M64 44v12M64 72v12M44 64h12M72 64h12"/></svg>',
  );
  private cells = el('cells', '<i></i><i></i><i></i>');
  private menu = el('menu');
  private load = el('load', '<span></span><div class="bar"><div></div></div>');
  private radioT = 0;
  private last: Record<string, string> = {};
  /** How to draw each readout and the open menu again, for when the language changes. */
  private draws: Record<string, () => void> = {};
  settings: Settings = { quality: 'auto', volume: 0.9, sens: 1, bright: 1, radio: true, lang: 'en' };
  onSettings: (s: Settings) => void = () => {};
  private queue: { who: Key; text: RadioLine; hold?: number }[] = [];
  /** Return the transmission length in seconds, or zero if only subtitles are available. */
  onRadio: (line: RadioLine | null) => number = () => 0;
  constructor(root: HTMLElement) {
    const stat = el('stat');
    stat.append(this.cover, this.hp, this.st);
    this.radioEl.setAttribute('aria-live', 'polite');
    this.hud.append(this.obj, stat, this.radioEl, this.warn, this.promptEl, this.mark, this.sight, this.cells);
    root.append(this.hud, this.menu, this.load);
    try {
      Object.assign(this.settings, JSON.parse(localStorage.getItem('sb-settings') ?? '{}'));
    } catch {
      /* storage unavailable */
    }
    setLang(this.settings.lang);
    this.load.children[0].textContent = t('loading');
  }
  private store(s: Partial<Settings>) {
    Object.assign(this.settings, s);
    try {
      localStorage.setItem('sb-settings', JSON.stringify(this.settings));
    } catch {
      /* storage unavailable */
    }
  }
  /** Change language on the spot: whatever is on screen is drawn again in the new one. */
  private speak(l: Lang) {
    this.store({ lang: l });
    setLang(l);
    for (const draw of Object.values(this.draws)) draw();
    (this.menu.querySelector('.langs [aria-pressed="true"]') as HTMLElement | null)?.focus({ preventScroll: true });
  }
  private set(k: string, v: string, f: () => void) {
    this.draws[k] = f;
    if (this.last[k] !== v) {
      this.last[k] = v;
      f();
    }
  }
  progress(f: number) {
    (this.load.querySelector('.bar > div') as HTMLElement).style.transform = `scaleX(${f})`;
    if (f >= 1) this.load.remove();
  }
  show(on: boolean) {
    this.hud.classList.toggle('on', on);
  }
  flash(f: number) {
    this.hud.style.visibility = f > 0.4 ? 'hidden' : '';
  }
  /** n fills the {n} in the second line. */
  objective(title: Key | null, sub: Key | null = null, n: number | string = '') {
    this.set('obj', `${title}|${sub}|${n}`, () => {
      this.obj.children[0].textContent = title ? t(title) : '';
      this.obj.children[1].textContent = sub ? t(sub, { n }) : '';
    });
  }
  /** Queue a radio line. One with its own hold reacts to what has just happened, so anything still waiting is stale and makes way. */
  radio(who: Key, text: RadioLine, hold?: number) {
    if (hold) this.queue = [];
    this.queue.push({ who, text, hold });
  }
  clearRadio() {
    this.onRadio(null);
    this.queue = [];
    this.radioT = 0;
    this.radioEl.classList.remove('on');
    delete this.draws.radio;
  }
  get speaking() {
    return this.radioT > 0 || this.queue.length > 0;
  }
  vitals(hp: number, stamina: number, cover: 'safe' | 'open' | 'none') {
    this.set('hp', hp.toFixed(0), () => {
      (this.hp.firstChild as HTMLElement).style.transform = `scaleX(${Math.max(0, hp / 100)})`;
      this.hp.classList.toggle('low', hp < 40);
    });
    this.set('st', stamina.toFixed(2), () => {
      (this.st.firstChild as HTMLElement).style.transform = `scaleX(${stamina})`;
      this.st.style.opacity = stamina > 0.995 ? '0' : '1';
    });
    this.set('cv', cover, () => {
      this.cover.className = `cover ${cover}`;
      this.cover.style.visibility = cover === 'none' ? 'hidden' : '';
      this.cover.children[1].textContent = t(cover === 'safe' ? 'safe' : 'open');
    });
  }
  warning(text: Key | null, f = 0) {
    this.set('wn', text ?? '', () => {
      this.warn.classList.toggle('on', !!text);
      if (text) {
        this.warn.classList.toggle('orbital', text === 'w_strike');
        this.warn.children[0].textContent = t(text);
      }
    });
    if (text) (this.warn.querySelector('.bar > div') as HTMLElement).style.transform = `scaleX(${f.toFixed(3)})`;
  }
  prompt(key: string | null, text: Key | null = null, hold = -1) {
    this.set('pr', `${key}|${text}|${hold >= 0}`, () => {
      this.promptEl.classList.toggle('on', !!key);
      this.promptEl.classList.toggle('hold', hold >= 0);
      if (key && text) this.promptEl.children[0].innerHTML = `<kbd>${key}</kbd>${t(text)}`;
    });
    if (hold >= 0) (this.promptEl.querySelector('.bar > div') as HTMLElement).style.transform = `scaleX(${hold.toFixed(3)})`;
  }
  gunner(on: boolean, charge = 0, cells = 3) {
    this.sight.classList.toggle('on', on);
    this.cells.classList.toggle('on', on);
    if (!on) return;
    this.sight.querySelector('.arc')!.setAttribute('stroke-dasharray', `${(charge * 100).toFixed(1)} 100`);
    [...this.cells.children].forEach((c, i) => c.classList.toggle('full', i < cells));
  }
  marker(p: THREE.Vector3 | null, cam: THREE.PerspectiveCamera, d = 0) {
    if (!p) {
      this.mark.classList.remove('on');
      return;
    }
    const v = p.clone().project(cam);
    const w = innerWidth,
      h = innerHeight;
    let x = (v.x * 0.5 + 0.5) * w,
      y = (-v.y * 0.5 + 0.5) * h;
    if (v.z > 1) {
      x = w - x;
      y = h * 0.8;
    }
    x = Math.min(w - 46, Math.max(46, x));
    y = Math.min(h * 0.8, Math.max(h * 0.15, y));
    this.mark.classList.add('on');
    this.mark.style.transform = `translate(${x.toFixed(1)}px, ${(y - 36).toFixed(1)}px) translateX(-50%)`;
    this.set('mk', d.toFixed(0), () => {
      this.mark.children[1].textContent = `${d.toFixed(0)} m`;
    });
  }
  update(dt: number) {
    if (this.radioT > 0) {
      this.radioT -= dt;
      if (this.radioT <= 0) {
        this.radioEl.classList.remove('on');
        this.radioT = 0;
      }
    }
    if (dt > 0 && this.radioT <= 0 && this.queue.length) {
      const q = this.queue.shift()!,
        duration = this.onRadio(q.text);
      this.radioT = duration ? Math.max(q.hold ?? 1.9, duration) : q.hold ?? 1.8 + syllables(t(q.text)) * 0.15;
      (this.draws.radio = () => {
        const i = document.createElement('i');
        i.textContent = t(q.who);
        this.radioEl.replaceChildren(i, t(q.text));
      })();
      this.radioEl.classList.toggle('on', this.settings.radio);
    }
  }

  /** Show a menu; html and ready run again whenever the language changes. */
  private open(html: () => string, shade: boolean, acts: [Key, () => void, boolean?][], ready = () => {}) {
    const button = (cls: string, text: string, f: () => void) => {
      const b = el(cls, text, 'button') as HTMLButtonElement;
      b.type = 'button';
      b.onclick = f;
      return b;
    };
    (this.draws.menu = () => {
      this.menu.className = `menu on${shade ? ' shade' : ''}`;
      this.menu.innerHTML = `<div class="panel">${html()}</div>`;
      const panel = this.menu.firstChild as HTMLElement,
        box = el('acts'),
        langs = el('langs');
      for (const [k, f, alt] of acts) box.append(button(alt ? 'alt' : '', t(k), f));
      panel.insertBefore(box, panel.querySelector('.keys, .sets'));
      langs.setAttribute('role', 'group');
      langs.setAttribute('aria-label', t('language'));
      for (const [code, name, tag] of LANGS) {
        const b = button('', name, () => this.speak(code));
        b.lang = tag;
        b.setAttribute('aria-pressed', String(code === lang()));
        langs.append(b);
      }
      this.menu.append(langs);
      ready();
    })();
    (this.menu.querySelector('.acts button') as HTMLElement).focus({ preventScroll: true });
  }
  close() {
    delete this.draws.menu;
    this.menu.className = 'menu';
    this.menu.innerHTML = '';
  }
  title(start: () => void) {
    this.open(() => `<h1>STONE BURNER</h1><p>${t('brief')}</p>${keys()}`, false, [['start', start]]);
  }
  pause(resume: () => void, retry: () => void, restart: () => void) {
    const g = (i: string) => this.menu.querySelector(`#${i}`) as HTMLInputElement;
    const save = () => {
      this.store({
        quality: g('q').value as Quality,
        volume: +g('v').value,
        sens: +g('s').value,
        bright: +g('b').value,
        radio: g('r').checked,
      });
      this.radioEl.classList.toggle('on', this.settings.radio && this.radioT > 0);
      this.onSettings(this.settings);
    };
    this.open(
      () =>
        `<h2>${t('paused')}</h2>${keys()}<div class="sets"><label for="q">${t('quality')}</label><select id="q">${(['auto', 'high', 'medium', 'low'] as const).map((q) => `<option value="${q}">${t(`q_${q}`)}</option>`).join('')}</select><label for="b">${t('bright')}</label><input id="b" type="range" min="0.8" max="1.5" step="0.05"><label for="v">${t('volume')}</label><input id="v" type="range" min="0" max="1" step="0.05"><label for="s">${t('sens')}</label><input id="s" type="range" min="0.3" max="2.5" step="0.1"><label for="r">${t('subs')}</label><input id="r" type="checkbox"></div>`,
      true,
      [
        ['resume', resume],
        ['retry', retry, true],
        ['restart', restart, true],
      ],
      () => {
        g('q').value = this.settings.quality;
        g('b').value = String(this.settings.bright);
        g('v').value = String(this.settings.volume);
        g('s').value = String(this.settings.sens);
        g('r').checked = this.settings.radio;
        for (const i of ['q', 'b', 'v', 's', 'r']) g(i).oninput = save;
      },
    );
  }
  failed(why: Cause, retry: () => void, restart: () => void) {
    this.open(() => `<h2>${t('dead')}</h2><p>${run(t(`why_${why}`), t(`tip_${why}`))}</p>`, true, [
      ['retry', retry],
      ['restart', restart, true],
    ]);
  }
  ended(stats: [Key, string][], again: () => void) {
    this.open(
      () =>
        `<h2>${t('won')}</h2><p>${t('wonText')}</p><dl class="stats">${stats.map(([k, v]) => `<dt>${t(k)}</dt><dd>${v}</dd>`).join('')}</dl>`,
      false,
      [['again', again]],
    );
  }
  fatal(msg: string) {
    this.load.remove();
    this.menu.className = 'menu on';
    this.menu.innerHTML = `<div class="err"><h2>${t('cantStart')}</h2>${msg}</div>`;
  }
  get menuOpen() {
    return this.menu.classList.contains('on');
  }
}
