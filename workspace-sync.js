'use strict';

const orbitSync = (() => {
  const equal = (a, b) => {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
  };

  function validWorkspace(data) {
    const records = items => Array.isArray(items) &&
      items.every(item => item && typeof item.id === 'string' && item.id.length > 0) &&
      new Set(items.map(item => item.id)).size === items.length;
    return data && records(data.spaces) && records(data.initiatives) && data.initiatives.every(
      item => item.subInitiatives == null || records(item.subInitiatives)
    );
  }

  function normalize(data) {
    if (!validWorkspace(data)) throw new Error('Orbit could not read this workspace.');
    return { ...data, initiatives: data.initiatives.map(item => ({ ...item, subInitiatives: item.subInitiatives || [] })) };
  }

  function mergeWorkspace(base, local, remote, prefer = 'local') {
    const conflicts = [];
    function merge(before, here, there, path) {
      if (equal(here, before)) return there;
      if (equal(there, before) || equal(there, here)) return here;
      if (Array.isArray(here) && Array.isArray(there)) {
        const map = items => new Map((items || []).map(item => [item.id, item]));
        const [old, current, incoming] = [before, here, there].map(map);
        return [...new Set([...current.keys(), ...incoming.keys()])].flatMap(id => {
          const result = merge(old.get(id), current.get(id), incoming.get(id), [...path, id]);
          return result === undefined ? [] : [result];
        });
      }
      if (here && there && typeof here === 'object' && typeof there === 'object') {
        const keys = new Set([...Object.keys(here), ...Object.keys(there)]);
        return Object.fromEntries([...keys].flatMap(key => {
          if (path.length === 0 && key === 'updatedAt') return [];
          const value = merge(before?.[key], here[key], there[key], [...path, key]);
          return value === undefined ? [] : [[key, value]];
        }));
      }
      conflicts.push(path.join(' / '));
      return prefer === 'remote' ? there : here;
    }
    const content = ({ updatedAt, ...data }) => data;
    return { data: merge(content(base), content(local), content(remote), []), conflicts };
  }

  function normalizeConfig({ url, key, passphrase }) {
    if (![url, key, passphrase].every(value => typeof value === 'string' && value.trim())) {
      throw new Error('Enter a project URL, publishable key and workspace passphrase.');
    }
    const target = new URL(url.trim());
    if (target.protocol !== 'https:' || target.pathname !== '/' || target.search || target.hash || target.username || target.password) {
      throw new Error('Enter the HTTPS origin of your Supabase project.');
    }
    const publishableKey = key.trim();
    const claims = publishableKey.split('.')[1];
    let anon = false;
    try { anon = JSON.parse(atob(claims.replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; } catch {}
    if (!publishableKey.startsWith('sb_publishable_') && !anon) {
      throw new Error('Use the publishable or anonymous key from Supabase.');
    }
    return { url: target.origin, key: publishableKey, passphrase: passphrase.trim() };
  }

  function encodeKey(config) {
    const bytes = new TextEncoder().encode(JSON.stringify(normalizeConfig(config)));
    return 'orbit1.' + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
  }

  function decodeKey(value) {
    try {
      if (value.length > 10000 || !value.trim().startsWith('orbit1.')) throw new Error();
      const bytes = Uint8Array.from(atob(value.trim().slice(7)), character => character.charCodeAt(0));
      return normalizeConfig(JSON.parse(new TextDecoder().decode(bytes)));
    } catch {
      throw new Error('This connection key is invalid. Copy a fresh key from a connected device.');
    }
  }

  return { equal, normalize, mergeWorkspace, normalizeConfig, encodeKey, decodeKey };
})();

if (typeof module !== 'undefined') module.exports = orbitSync;
