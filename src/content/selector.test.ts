import { beforeEach, describe, expect, it } from 'vitest';
import type { Selector } from '../shared/types';
import {
  accessibleName,
  computeRole,
  findElement,
  findElements,
  generateSelector,
  resolveTarget,
} from './selector';

// Note: jsdom does no layout, so these tests cover aria-hidden / `hidden` /
// inline display:none only. Stylesheet-driven hiding needs a real browser.

function render(html: string): void {
  document.body.innerHTML = html;
}

function $(css: string): Element {
  const el = document.querySelector(css);
  if (!el) throw new Error(`no element for ${css}`);
  return el;
}

beforeEach(() => render(''));

describe('generateSelector priority', () => {
  it('1. testid wins', () => {
    render('<button data-testid="a">저장</button>');
    expect(generateSelector($('button'))).toEqual({ strategy: 'testid', testid: 'a' });
  });

  it('2. role + name from text content', () => {
    render('<button>저장</button>');
    expect(generateSelector($('button'))).toEqual({ strategy: 'role', role: 'button', name: '저장' });
  });

  it('2. aria-label overrides text content', () => {
    render('<button aria-label="닫기">✕</button>');
    expect(generateSelector($('button'))).toEqual({ strategy: 'role', role: 'button', name: '닫기' });
  });

  it('2. aria-label on an empty button', () => {
    render('<button aria-label="닫기"></button>');
    expect(generateSelector($('button'))).toEqual({ strategy: 'role', role: 'button', name: '닫기' });
  });

  it('2. explicit role attribute beats the tag', () => {
    render('<button role="tab">일반</button>');
    expect(generateSelector($('button'))).toEqual({ strategy: 'role', role: 'tab', name: '일반' });
  });

  it('2. aria-hidden icon text is left out of the name', () => {
    render('<button><span aria-hidden="true">🔍</span>검색</button>');
    expect(generateSelector($('button'))).toEqual({ strategy: 'role', role: 'button', name: '검색' });
  });

  it('2. input falls back to placeholder', () => {
    render('<input placeholder="이메일">');
    expect(generateSelector($('input'))).toEqual({ strategy: 'role', role: 'textbox', name: '이메일' });
  });

  it('2. a <label> beats the placeholder', () => {
    render('<label for="e">이메일 주소</label><input id="e" placeholder="you@example.com">');
    expect(accessibleName($('input'))).toBe('이메일 주소');
  });

  it('3. text without a role warns', () => {
    render('<div>저장</div>');
    const s = generateSelector($('div'));
    expect(s).toMatchObject({ strategy: 'text', text: '저장' });
    expect(s.warning).toContain('role이 없는');
  });

  it('3. aria-label is ignored by the text strategy', () => {
    render('<div aria-label="닫기">✕</div>');
    expect(generateSelector($('div'))).toMatchObject({ strategy: 'text', text: '✕' });
  });

  it('3. a role without a name gets its own warning', () => {
    render('<ul><li>설정</li></ul>');
    const s = generateSelector($('li'));
    expect(s).toMatchObject({ strategy: 'text', text: '설정' });
    expect(s.warning).toContain('listitem');
    expect(s.warning).toContain('이름이 없어');
  });

  it('4. no text and no role falls back to css', () => {
    render('<div aria-label="닫기"><svg></svg></div>');
    const s = generateSelector($('div'));
    expect(s.strategy).toBe('css');
    expect(s.warning).toBeTruthy();
  });

  it('4. css uses the id when there is one', () => {
    render('<span id="x"></span>');
    expect(generateSelector($('span'))).toMatchObject({ strategy: 'css', css: '#x' });
  });

  it('4. css path uses nth-of-type among siblings', () => {
    render('<div><span></span><span></span></div>');
    const s = generateSelector($('span:nth-of-type(2)'));
    expect(s.strategy).toBe('css');
    expect(s.strategy === 'css' && s.css).toMatch(/> span:nth-of-type\(2\)$/);
  });
});

describe('computeRole', () => {
  it.each([
    ['<dialog open>d</dialog>', 'dialog'],
    ['<input type="number">', 'spinbutton'],
    ['<input type="checkbox">', 'checkbox'],
    ['<select><option>a</option></select>', 'combobox'],
    ['<a href="/x">x</a>', 'link'],
    ['<summary>열기</summary>', 'button'],
  ])('%s → %s', (html, role) => {
    render(html);
    expect(computeRole(document.body.firstElementChild!)).toBe(role);
  });

  it('<a> without href has no role', () => {
    render('<a>x</a>');
    expect(computeRole($('a'))).toBeNull();
  });
});

describe('resolveTarget', () => {
  it('walks up from a span to its button', () => {
    render('<button><span>저장</span></button>');
    const target = resolveTarget($('span'));
    expect(target).toBe($('button'));
    expect(generateSelector(target)).toEqual({ strategy: 'role', role: 'button', name: '저장' });
  });

  it.each([
    ['<div role="switch" aria-checked="false"><span>x</span></div>', '[role=switch]'],
    ['<div role="option"><span>x</span></div>', '[role=option]'],
    ['<div role="menuitemcheckbox"><span>x</span></div>', '[role=menuitemcheckbox]'],
  ])('stops at %s', (html, css) => {
    render(html);
    expect(resolveTarget($('span'))).toBe($(css));
  });
});

describe('duplicates and hidden elements', () => {
  it('second of two identical buttons gets nth 1', () => {
    render('<button>저장</button><button>저장</button>');
    const second = document.querySelectorAll('button')[1];
    const s = generateSelector(second);
    expect(s).toMatchObject({ strategy: 'role', role: 'button', name: '저장', nth: 1 });
    expect(s.warning).toContain('2개');
    expect(findElement(s)).toBe(second);
  });

  it.each([
    ['aria-hidden', '<div aria-hidden="true"><button>저장</button></div>'],
    ['hidden attr', '<div hidden><button>저장</button></div>'],
    ['display:none', '<div style="display:none"><button>저장</button></div>'],
  ])('a %s button does not count toward nth', (_label, hiddenHtml) => {
    render(`${hiddenHtml}<button id="v">저장</button>`);
    const s = generateSelector($('#v'));
    expect(s).toEqual({ strategy: 'role', role: 'button', name: '저장' });
    expect(findElements(s)).toEqual([$('#v')]);
    expect(findElement(s)).toBe($('#v'));
  });

  it('a hidden element itself is not given a role selector', () => {
    render('<button aria-hidden="true">저장</button>');
    const s = generateSelector($('button'));
    expect(s.strategy).toBe('text');
    expect(findElement(s)).toBe($('button'));
  });

  it('role matching normalizes whitespace like recording does', () => {
    render('<button>  저장\n   하기 </button>');
    const s: Selector = { strategy: 'role', role: 'button', name: '저장 하기' };
    expect(findElement(s)).toBe($('button'));
  });
});
