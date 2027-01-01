'use strict';
const GITHUB_USER = 'mdishauq', GITHUB_REPO = 'portfolio', BRANCH = 'main';
const API = `https://api.github.com/repos/${GITHUB_USER}/${GITHUB_REPO}/contents`;
const RAW = `https://raw.githubusercontent.com/${GITHUB_USER}/${GITHUB_REPO}/${BRANCH}`;

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
};
const file = (folder, name) => `${RAW}/${folder}/${encodeURI(name)}`;
const webLink = (url, text) => /^https?:\/\//i.test(url || '') &&
  el('a', { href: url, target: '_blank', rel: 'noopener', className: 'link', textContent: text });
const para = text => text && el('p', { textContent: text });

// ---------- Lists (projects, skills, certifications) ----------
const CARDS = {
  projects(d, i) {
    const media = d.video ? el('video', { src: file('projects', d.video), controls: true, preload: 'metadata' })
      : d.thumbnail && el('img', { src: file('projects', d.thumbnail), alt: `${d.title} thumbnail` });
    const tech = Array.isArray(d.technologies) && d.technologies.length &&
      el('span', { className: 'tech', textContent: d.technologies.map(t => `[ ${t} ]`).join(' ') });
    return [el('h3', { textContent: `${String(i + 1).padStart(2, '0')} / ${d.title}` }), media, para(d.description), tech, webLink(d.github, 'VIEW ON GITHUB ↗')];
  },
  skills(d) {
    return [d.icon && el('img', { src: file('skills', d.icon), alt: '', className: 'icon' }), el('h3', { textContent: d.name }),
      d.proficiency && el('span', { className: 'level', textContent: d.proficiency }), para(d.description)];
  },
  certifications(d) {
    return [d.certificate_image && el('img', { src: file('certifications', d.certificate_image), alt: `${d.title} certificate` }),
      el('h3', { textContent: d.title }), para([d.issuer, d.date].filter(Boolean).join(' · ')), para(d.description), webLink(d.credential_url, 'VIEW CREDENTIAL ↗')];
  }
};

async function loadList(folder, box) {
  try {
    const res = await fetch(`${API}/${folder}?ref=${BRANCH}`);
    if (!res.ok && res.status !== 404) throw new Error(res.status);
    const files = res.status === 404 ? [] : await res.json();
    const results = await Promise.allSettled(files.filter(f => f.name.endsWith('.json'))
      .map(f => fetch(f.download_url).then(r => r.json())));
    const cards = results.filter(r => r.status === 'fulfilled')
      .map((r, i) => el('article', { className: 'card' }, ...CARDS[folder](r.value, i)));
    box.replaceChildren(...(cards.length ? cards : [para('Nothing here yet.')]));
  } catch (err) {
    console.error(err);
    box.replaceChildren(para('Could not load right now. Please try again later.'));
  }
}

// ---------- About page ----------
function renderAbout(data) {
  $('headline').textContent = data.headline;
  $('intro').textContent = data.intro;
  const boxes = (data.messages || []).map(m => el('article', { className: `message ${m.side === 'left' ? 'left' : ''}` },
    el('div', { className: 'body' }, m.heading && el('h2', { textContent: m.heading }), para(m.text)),
    m.image && el('img', { src: `${RAW}/${encodeURI(m.image)}`, alt: m.heading || '' })));
  $('messages').replaceChildren(...boxes);
  $('messages').hidden = !boxes.length;
  $('about-columns').replaceChildren(...(data.about || []).map(c =>
    el('div', {}, el('h3', { textContent: c.title }), para(c.text))));
}

async function loadAbout() {
  let data = ABOUT_DEFAULTS;
  try {
    const res = await fetch(`${RAW}/content/about.json`, { cache: 'no-cache' });
    if (res.ok) data = { ...ABOUT_DEFAULTS, ...await res.json() };
  } catch (err) {
    console.error(err);
  }
  renderAbout(data);
}

function countViews() {
  // Your own browser (marked by the admin page) is shown the count but not counted
  const path = localStorage.getItem('is-owner') ? '' : '/up';
  fetch(`https://api.counterapi.dev/v1/mdishauq-portfolio/visits${path}`)
    .then(res => res.json())
    .then(data => { $('view-count').textContent = data.count.toLocaleString(); })
    .catch(() => { $('view-count').textContent = '--'; });
}

for (const folder of Object.keys(CARDS)) {
  const box = $(`${folder}-list`);
  if (box) loadList(folder, box);
}
if ($('about-columns')) loadAbout();
if ($('profile-photo')) $('profile-photo').src = `${RAW}/images/profile.png`;
if ($('view-count')) countViews();
