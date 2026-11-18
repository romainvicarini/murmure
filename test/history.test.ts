import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createHistory } from '../src/main/store/history';

const entry = (text: string) => ({ text, app: 'notepad.exe', words: text.split(' ').length, inserted: true });

describe('history', () => {
  it('ajoute, liste du plus récent au plus ancien et persiste', () => {
    const dir = mkdtempSync(join(tmpdir(), 'murmure-'));
    const h = createHistory(dir, 100);
    h.add(entry('premier'));
    h.add(entry('second'));
    expect(h.list().map((e) => e.text)).toEqual(['second', 'premier']);
    expect(createHistory(dir, 100).list().map((e) => e.text)).toEqual(['second', 'premier']);
  });

  it('supprime une entrée et vide tout', () => {
    const dir = mkdtempSync(join(tmpdir(), 'murmure-'));
    const h = createHistory(dir, 100);
    const a = h.add(entry('a'));
    h.add(entry('b'));
    h.remove(a.id);
    expect(createHistory(dir, 100).list().map((e) => e.text)).toEqual(['b']);
    h.clear();
    expect(readFileSync(join(dir, 'history.jsonl'), 'utf8')).toBe('');
  });

  it('garde au plus maxEntries, les plus récentes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'murmure-'));
    const h = createHistory(dir, 2);
    ['1', '2', '3'].forEach((t) => h.add(entry(t)));
    expect(createHistory(dir, 2).list().map((e) => e.text)).toEqual(['3', '2']);
  });

  it('ignore une ligne abîmée', () => {
    const dir = mkdtempSync(join(tmpdir(), 'murmure-'));
    writeFileSync(join(dir, 'history.jsonl'), '{"id":"x","ts":"2026-01-01T00:00:00.000Z","text":"ok","app":"","words":1,"inserted":true}\n{"id":');
    expect(createHistory(dir, 10).list().map((e) => e.text)).toEqual(['ok']);
  });
});
