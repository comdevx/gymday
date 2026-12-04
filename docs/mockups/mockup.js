import { PLAN, WEEK, SHORT } from '../../data.js';
// Mockup-only state from URL: day, today, theme, done (key:n,...|all), fin (days fully done, e.g. 1,3),
// swap (key:optionIndex,...), scroll=1 (scroll to first unfinished card, as the real app would on load)
const q = new URLSearchParams(location.search);
const day = +q.get('day') || 1, today = +(q.get('today') ?? day);
document.documentElement.dataset.theme = q.get('theme') || 'light';
const parseMap = s => Object.fromEntries(s.split(',').filter(Boolean).map(p => { const [k, n] = p.split(':'); return [k, +n]; }));
const doneArg = q.get('done') || '';
const plan = PLAN[day];
const doneMap = doneArg === 'all' ? Object.fromEntries((plan.exercises || []).map(e => [e.key, e.sets])) : parseMap(doneArg);
const swapMap = parseMap(q.get('swap') || '');
const finDays = (q.get('fin') || '').split(',').filter(Boolean).map(Number);
const isComplete = d => { const p = PLAN[d]; if (!p.exercises) return false;
  return d === day ? p.exercises.every(e => (doneMap[e.key] || 0) >= e.sets) : finDays.includes(d); };
const dayDone = isComplete(day);

document.getElementById('days').innerHTML = WEEK.map(d => {
  const cls = ['pill', d === day && 'sel', d === today && d !== day && 'today'].filter(Boolean).join(' ');
  return `<button class="${cls}" type="button"><span>${SHORT[d]}</span><i class="mark${isComplete(d) ? '' : ' off'}">✓</i></button>`;
}).join('');
document.getElementById('title').innerHTML = dayDone
  ? `<b>${plan.name}</b> <span class="muted">· เสร็จแล้ว ✓</span>`
  : `<b>${plan.name}</b> <span class="muted">· ${plan.focus}</span>`;

const main = document.getElementById('main');
if (!plan.exercises) {
  main.innerHTML = `<section class="rest"><p>${plan.rest}</p></section>`;
} else {
  main.innerHTML = `<div class="list">` + plan.exercises.map(e => {
    const si = swapMap[e.key] || 0, o = e.options[si], n = doneMap[e.key] || 0, fin = n >= e.sets;
    const target = o.target ?? e.target;
    const presc = e.sets > 1 ? `${e.sets} เซ็ต × ${target}` : target;
    const others = e.options.filter((_, i) => i !== si);
    const alts = fin || !others.length ? '' : others.length === 1
      ? `<div class="alts"><button type="button" class="alt">หรือ ${others[0].name} ⇄</button></div>`
      : `<div class="alts"><span>หรือ</span>${others.map(x => `<button type="button" class="alt">${x.name}</button>`).join('<span aria-hidden="true">·</span>')}</div>`;
    const dots = Array.from({ length: e.sets }, (_, i) => {
      const on = i < n, next = n > 0 && !fin && i === n;
      const single = e.sets === 1;
      return `<button type="button" class="dot ${on ? 'on' : next ? 'next' : ''}${single ? ' single' : ''}" aria-label="เซ็ต ${i + 1}">${on ? '✓' : single ? '' : i + 1}</button>`;
    }).join('');
    return `<article class="card ${fin ? 'fin' : ''}">
      <div class="ph"><img src="../../${o.img}" alt="${o.name}"${o.pos ? ` style="object-position:${o.pos}"` : ''}></div>
      <div class="body">
        <h2>${o.name}</h2>
        <p class="presc">${presc}</p>
        ${alts}
        <div class="dots">${dots}</div>
      </div></article>`;
  }).join('') + `</div>`;
  if (q.get('scroll') === '1') {
    const first = main.querySelector('.card:not(.fin)');
    if (first) scrollTo(0, first.getBoundingClientRect().top + scrollY - document.querySelector('.top').offsetHeight - 8);
  }
}
