'use strict';
// Same repository settings as script.js
const OWNER = 'mdishauq', REPO = 'portfolio', BRANCH = 'main';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const RAW = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}`;
const MB = 1024 * 1024;
const IMAGES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const VIDEOS = ['video/mp4', 'video/webm'];

const TYPES = {
  certifications: { label: 'certification', title: 'title', media: 'certificate_image', fields: [
    ['title', 'Title', { required: true }], ['issuer', 'Issuer'], ['date', 'Date (as it should appear)'],
    ['description', 'Description', { area: true }], ['credential_url', 'Credential link', { url: true }],
    ['certificate_image', 'Certificate image', { file: true }]] },
  projects: { label: 'project', title: 'title', media: 'thumbnail', fields: [
    ['title', 'Title', { required: true }], ['description', 'Description', { area: true, required: true }],
    ['github', 'GitHub link', { url: true, required: true }], ['technologies', 'Technologies (comma separated)', { list: true }],
    ['thumbnail', 'Thumbnail image or video', { file: true, video: true }]] },
  skills: { label: 'skill', title: 'name', media: 'icon', fields: [
    ['name', 'Name', { required: true }], ['proficiency', 'Proficiency (e.g. Intermediate)'],
    ['description', 'Description', { area: true }], ['icon', 'Icon (PNG, JPG or WebP)', { file: true }]] }
};

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
};

let token = '', tab = 'certifications', items = [], files = [], editing = null;
let picked = null, pickedUrl = '', photo = null, busy = false, loadId = 0;

function say(message, kind = '', target = $('status')) {
  target.textContent = message;
  target.className = `status ${target.id === 'status' ? 'banner ' : ''}${kind}`;
}

// ---------- GitHub ----------
async function gh(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(API + path, {
      method, cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('Could not reach GitHub. Check your internet connection.');
  }
  if (res.ok) return res.json();
  const detail = (await res.json().catch(() => ({}))).message || res.statusText;
  const hints = {
    401: 'The token is wrong or has expired.',
    403: 'GitHub refused. Check the token has "Contents: Read and write" (or wait if you hit the rate limit).',
    404: 'Not found. Check the token has access to the portfolio repository.',
    409: 'The repository changed while saving. Please try again.',
    422: 'The repository changed while saving. Please try again.'
  };
  const error = new Error(`${hints[res.status] || 'GitHub error.'} (${res.status}: ${detail})`);
  error.status = res.status;
  throw error;
}

async function listFolder(folder) {
  try {
    return await gh(`/contents/${folder}?ref=${BRANCH}`);
  } catch (e) {
    if (e.status === 404) return []; // folder does not exist yet
    throw e;
  }
}

const fromBase64 = text => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, '')), c => c.charCodeAt(0)));

const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(new Error('Could not read that file.'));
  reader.readAsDataURL(blob);
});

// One commit for all changes, so an item and its image are never half saved.
// changes: [{ path, text }] | [{ path, blob }] | [{ path, remove: true }]
async function commit(message, changes) {
  const tree = [];
  for (const c of changes) {
    const entry = { path: c.path, mode: '100644', type: 'blob' };
    if (c.remove) entry.sha = null;
    else if (c.blob) entry.sha = (await gh('/git/blobs', 'POST', { content: await toBase64(c.blob), encoding: 'base64' })).sha;
    else entry.content = c.text;
    tree.push(entry);
  }
  for (let attempt = 1; ; attempt++) {
    const head = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha;
    const base = (await gh(`/git/commits/${head}`)).tree.sha;
    const newTree = await gh('/git/trees', 'POST', { base_tree: base, tree });
    const newCommit = await gh('/git/commits', 'POST', { message, tree: newTree.sha, parents: [head] });
    try {
      return await gh(`/git/refs/heads/${BRANCH}`, 'PATCH', { sha: newCommit.sha, force: false });
    } catch (e) {
      if (e.status !== 422 || attempt >= 2) throw e;
    }
  }
}

// ---------- Images ----------
async function shrink(file, maxSide, type) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That image could not be opened.'); });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.type === type) return file;
  const canvas = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve, type, 0.88));
}

async function prepare(file, allowVideo) {
  const isVideo = VIDEOS.includes(file.type);
  if (!IMAGES.includes(file.type) && !(allowVideo && isVideo)) {
    throw new Error(allowVideo ? 'Use a PNG, JPG, WebP, GIF, MP4 or WebM file.' : 'Use a PNG, JPG, WebP or GIF image.');
  }
  const limit = isVideo ? 25 : file.type === 'image/gif' ? 5 : 15;
  if (file.size > limit * MB) throw new Error(`File is too large (maximum ${limit} MB).`);
  // Videos and GIFs are uploaded unchanged (resizing would stop the animation)
  const blob = isVideo || file.type === 'image/gif' ? file : await shrink(file, 1600, file.type);
  const ext = { 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/webm': 'webm' }[blob.type] || blob.type.split('/')[1];
  return { blob, ext, isVideo };
}

function dropZone(zone, input, onFile) {
  input.addEventListener('change', () => input.files[0] && onFile(input.files[0]));
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('over');
    if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
  });
}

// ---------- List and form ----------
async function load() {
  const id = ++loadId, folder = tab;
  items = []; files = [];
  renderList();
  say('Loading...', 'busy');
  try {
    const listing = await listFolder(folder);
    const loaded = await Promise.all(listing.filter(f => f.name.endsWith('.json')).map(async f => {
      const blob = await gh(`/git/blobs/${f.sha}`);
      try {
        return { file: f.name, data: JSON.parse(fromBase64(blob.content)) || {} };
      } catch {
        return { file: f.name, data: {}, broken: true };
      }
    }));
    if (id !== loadId) return false; // user switched tabs meanwhile
    files = listing.map(f => f.name);
    items = loaded;
    renderList();
    say('');
    return true;
  } catch (e) {
    if (id === loadId) say(e.message, 'error');
    return false;
  }
}

function renderList() {
  if (!TYPES[tab]) return; // photo tab has no list
  const type = TYPES[tab], query = $('search').value.toLowerCase();
  $('list-title').textContent = `${tab[0].toUpperCase()}${tab.slice(1)} (${items.length})`;
  const rows = items
    .filter(i => `${i.file} ${JSON.stringify(i.data)}`.toLowerCase().includes(query))
    .map(i => {
      const edit = el('button', { type: 'button', className: 'btn', textContent: 'Edit', disabled: !!i.broken, onclick: () => openForm(i) });
      const del = el('button', { type: 'button', className: 'btn danger', textContent: 'Delete', onclick: () => remove(i) });
      const name = i.broken ? `${i.file} (invalid JSON)` : i.data[type.title] || i.file;
      return el('li', {}, el('span', { className: 'name', textContent: name }), edit, del);
    });
  $('list').replaceChildren(...(rows.length ? rows : [el('li', { className: 'muted', textContent: 'Nothing to show.' })]));
}

function clearPicked() {
  if (pickedUrl) URL.revokeObjectURL(pickedUrl);
  picked = null;
  pickedUrl = '';
}

function openForm(item = null) {
  const type = TYPES[tab];
  editing = item;
  clearPicked();
  $('form-title').textContent = item ? `Edit ${type.label}` : `New ${type.label}`;
  $('cancel').textContent = item ? 'Cancel edit' : 'Clear';
  $('fields').replaceChildren(...type.fields.flatMap(([key, label, opt = {}]) => {
    const id = `f-${key}`;
    const heading = el('label', { htmlFor: id, textContent: label + (opt.required ? ' *' : '') });
    if (opt.file) return [heading, ...fileField(id, opt)];
    const input = el(opt.area ? 'textarea' : 'input', { id });
    const value = item?.data[key];
    input.value = Array.isArray(value) ? value.join(', ') : value || '';
    input.addEventListener('input', renderPreview);
    return [heading, input];
  }));
  renderPreview();
}

function fileField(id, opt) {
  const input = el('input', { id, type: 'file', accept: [...IMAGES, ...(opt.video ? VIDEOS : [])].join(',') });
  const note = el('span', { textContent: 'Drop a file here, or click to choose' });
  const zone = el('label', { className: 'drop' }, note, input);
  const form = editing;
  dropZone(zone, input, async file => {
    $('publish').disabled = true;
    try {
      const result = await prepare(file, opt.video);
      if (form !== editing || !input.isConnected) return; // form changed meanwhile
      clearPicked();
      picked = result;
      pickedUrl = URL.createObjectURL(result.blob);
      if ($('f-remove')) $('f-remove').checked = false;
      note.textContent = `${file.name} (${(result.blob.size / MB).toFixed(2)} MB)`;
      say('');
      renderPreview();
    } catch (e) {
      input.value = '';
      say(e.message, 'error');
    } finally {
      if (!busy) $('publish').disabled = false;
    }
  });
  const d = editing?.data, current = d && (d.video || d[TYPES[tab].media]);
  if (!current) return [zone];
  const box = el('input', { type: 'checkbox', id: 'f-remove', onchange: renderPreview });
  return [zone, el('label', { className: 'check' }, box, el('span', { textContent: `Remove current file (${current})` }))];
}

function readForm() {
  const data = { ...(editing?.data || {}) }; // keeps any extra fields you added by hand
  for (const [key, , opt = {}] of TYPES[tab].fields) {
    if (opt.file) continue;
    const value = $(`f-${key}`).value.trim();
    data[key] = opt.list ? value.split(',').map(s => s.trim()).filter(Boolean) : value;
  }
  return data;
}

function validate(data) {
  for (const [key, label, opt = {}] of TYPES[tab].fields) {
    if (opt.file) continue;
    const value = [].concat(data[key]).join(', ');
    if (opt.required && !value) return `${label} is required.`;
    // The portfolio inserts text as HTML, so anything tag-like would break the card
    if (/<[a-z!\/]/i.test(value)) return `${label}: remove "<" followed by a letter, your site would read it as HTML.`;
    if (opt.url && value && (!/^https?:\/\/[^\s"'<>]+$/i.test(value))) return `${label} must be a full link starting with https://`;
  }
  return '';
}

function renderPreview() {
  const type = TYPES[tab], d = readForm(), nodes = [];
  const removed = $('f-remove')?.checked;
  const current = !removed && (d.video || d[type.media]);
  const src = pickedUrl || (current ? `${RAW}/${tab}/${encodeURI(current)}` : '');
  if (src) {
    const isVideo = picked ? picked.isVideo : !!d.video;
    nodes.push(isVideo ? el('video', { src, controls: true }) : el('img', { src, alt: '', className: tab === 'skills' ? 'icon' : '' }));
  }
  const p = (text, className = '') => text && el('p', { textContent: text, className });
  nodes.push(el('h3', { textContent: d[type.title] || 'Untitled' }));
  if (tab === 'certifications') nodes.push(p(d.issuer, 'sub'), p(d.date, 'date'), p(d.description), d.credential_url && el('span', { className: 'link', textContent: 'View Credential' }));
  if (tab === 'projects') nodes.push(p(d.description), el('span', { className: 'link', textContent: 'View on GitHub' }), p(d.technologies.join(', '), 'tech'));
  if (tab === 'skills') nodes.push(p(d.proficiency, 'level'), p(d.description));
  $('preview').replaceChildren(...nodes.filter(Boolean));
}

// ---------- Save and delete ----------
function setBusy(value) {
  busy = value;
  document.querySelectorAll('#app-view button, #app-view input, #app-view textarea').forEach(n => { n.disabled = value; });
  if (!value) {
    $('photo-publish').disabled = !photo;
    renderList();
  }
}

async function run(message, job) {
  if (busy) return false;
  setBusy(true);
  say(message, 'busy');
  try {
    await job();
    return true;
  } catch (e) {
    say(e.message, 'error');
    return false;
  } finally {
    setBusy(false);
  }
}

// Old media is deleted only if it is in this folder and no other item uses it
function orphans(item, keep) {
  const media = TYPES[tab].media;
  return [...new Set([item?.data[media], item?.data.video])]
    .filter(name => name && !keep.includes(name) && files.includes(name))
    .filter(name => !items.some(o => o !== item && (o.data[media] === name || o.data.video === name)))
    .map(name => ({ path: `${tab}/${name}`, remove: true }));
}

const DONE = 'Saved to GitHub. Your site can take a few minutes to show the change.';

async function publish(event) {
  event.preventDefault();
  if (busy) return;
  const type = TYPES[tab], data = readForm(), problem = validate(data);
  if (problem) return say(problem, 'error');
  const removed = $('f-remove')?.checked;
  const ok = await run('Publishing...', async () => {
    const slug = data[type.title].toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || type.label;
    // Check names against the repository as it is now, so nothing gets overwritten
    const existing = (await listFolder(tab)).map(f => f.name.toLowerCase());
    let file = editing?.file;
    if (!file) {
      file = `${slug}.json`;
      for (let n = 2; existing.includes(file); n++) file = `${slug}-${n}.json`;
    }
    const changes = [];
    if (picked) {
      const name = `${slug}-${Date.now()}.${picked.ext}`;
      delete data.video;
      delete data[type.media];
      data[picked.isVideo ? 'video' : type.media] = name;
      changes.push({ path: `${tab}/${name}`, blob: picked.blob });
    } else if (removed) {
      delete data.video;
      delete data[type.media];
    }
    changes.push({ path: `${tab}/${file}`, text: JSON.stringify(data, null, 2) + '\n' });
    changes.push(...orphans(editing, [data[type.media], data.video]));
    await commit(`${editing ? 'Update' : 'Add'} ${type.label}: ${data[type.title]}`, changes);
  });
  if (ok) {
    openForm();
    if (await load()) say(DONE, 'ok');
  }
}

async function remove(item) {
  const type = TYPES[tab], name = item.data[type.title] || item.file;
  if (busy || !confirm(`Delete "${name}"? This removes it from your portfolio.`)) return;
  const ok = await run('Deleting...', () => commit(`Delete ${type.label}: ${name}`,
    [{ path: `${tab}/${item.file}`, remove: true }, ...orphans(item, [])]));
  if (ok) {
    openForm();
    if (await load()) say(DONE, 'ok');
  }
}

// ---------- Profile photo ----------
function showCurrentPhoto() {
  $('current-photo').src = `${RAW}/images/profile.png?t=${Date.now()}`;
}

dropZone($('photo-drop'), $('photo-input'), async file => {
  if (busy) return;
  try {
    const { blob } = await prepare(file, false);
    photo = await shrink(blob, 1000, 'image/png'); // your site expects profile.png
    $('current-photo').src = URL.createObjectURL(photo);
    $('photo-publish').disabled = false;
    say('Preview shown. Press "Publish photo" to save it.');
  } catch (e) {
    say(e.message, 'error');
  }
});

$('photo-publish').addEventListener('click', async () => {
  const ok = await run('Uploading photo...', () => commit('Update profile photo', [{ path: 'images/profile.png', blob: photo }]));
  if (ok) {
    photo = null;
    $('photo-input').value = '';
    $('photo-publish').disabled = true;
    say(DONE, 'ok');
  }
});

// ---------- Tabs and login ----------
function selectTab(name) {
  if (busy) return;
  tab = name;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  const isPhoto = name === 'photo';
  $('content-view').hidden = isPhoto;
  $('photo-view').hidden = !isPhoto;
  say('');
  if (isPhoto) {
    loadId++;
    photo = null;
    $('photo-input').value = '';
    $('photo-publish').disabled = true;
    showCurrentPhoto();
  } else {
    $('search').value = '';
    openForm();
    load();
  }
}

async function login(value, remember) {
  token = value;
  const status = $('login-status');
  say('Checking token...', 'busy', status);
  try {
    const repo = await gh('');
    if (repo.permissions && !repo.permissions.push) throw new Error('This account cannot write to the repository.');
    sessionStorage.setItem('admin-token', token);
    if (remember) localStorage.setItem('admin-token', token);
    localStorage.setItem('is-owner', 'true'); // your view counter will skip this browser
    $('token').value = '';
    say('', '', status);
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    selectTab('certifications');
  } catch (e) {
    token = '';
    if (e.status === 401) {
      sessionStorage.removeItem('admin-token');
      localStorage.removeItem('admin-token');
    }
    say(e.message, 'error', status);
  }
}

$('login-form').addEventListener('submit', e => {
  e.preventDefault();
  login($('token').value.trim(), $('remember').checked);
});
$('logout').addEventListener('click', () => {
  sessionStorage.removeItem('admin-token');
  localStorage.removeItem('admin-token');
  location.reload();
});
$('tabs').addEventListener('click', e => e.target.dataset.tab && selectTab(e.target.dataset.tab));
$('search').addEventListener('input', renderList);
$('new-item').addEventListener('click', () => openForm());
$('cancel').addEventListener('click', () => openForm());
$('item-form').addEventListener('submit', publish);
// A file dropped outside a drop area must not navigate away from the page
['dragover', 'drop'].forEach(name => window.addEventListener(name, e => e.preventDefault()));

const saved = sessionStorage.getItem('admin-token') || localStorage.getItem('admin-token');
if (saved) login(saved, false);
