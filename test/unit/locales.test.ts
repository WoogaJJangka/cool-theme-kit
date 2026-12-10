import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import i18next from 'i18next';
import { initI18next } from 'src/i18n/i18next';

import { env } from '../mocks/vscode';

const localesDirectory = join(__dirname, '..', '..', 'src', 'i18n', 'locales');
const readLocale = (code: string) => JSON.parse(readFileSync(join(localesDirectory, `${code}.json`), 'utf8')) as Record<string, unknown>;
const texts = (object: Record<string, unknown>, prefix = ''): Array<[string, string]> =>
  Object.entries(object).flatMap(([key, value]): Array<[string, string]> =>
    value && typeof value === 'object' ? texts(value as Record<string, unknown>, `${prefix}${key}.`) : [[`${prefix}${key}`, String(value)]],
  );

const codes = readdirSync(localesDirectory).map((file) => file.replace(/\.json$/, ''));
const english = new Map(texts(readLocale('en')));
/** The spelling of the standard (`zh-CN`): VS Code gives `zh-cn`, but nothing promises the lowercase */
const canonical = (code: string) => Intl.getCanonicalLocales(code)[0];

/** Starts the messages as the extension does, for a display language of VS Code */
const messagesFor = async (language: string) => {
  env.language = language;
  await initI18next();
};

describe('UI message locales', () => {
  const displayLanguage = env.language;
  after(async () => messagesFor(displayLanguage));

  it('has the regional locales this test is about', () => {
    for (const code of ['pt-br', 'pt-pt', 'zh-cn', 'zh-tw']) assert.ok(codes.includes(code), code);
  });

  for (const code of codes.filter((name) => name !== 'en')) {
    // Texts without {{values}} or $t() references, so that t(key) is the text of the file as it is
    const translated = texts(readLocale(code)).filter(([key, text]) => text !== english.get(key) && !/{{|\$t\(/.test(text));

    for (const language of new Set([code, canonical(code)])) {
      // i18next looks the resources up under the code in its canonical casing (zh-CN) unless told to use lowercase:
      // the four locales with a region were registered as zh-cn… and showed English
      it(`shows the texts of ${code}.json when the display language is ${language}`, async () => {
        assert.ok(translated.length > 0, `${code}.json has no text of its own`);
        await messagesFor(language);
        assert.deepEqual(translated.filter(([key, text]) => i18next.t(key) !== text).map(([key]) => key), []);
        assert.equal(i18next.resolvedLanguage, code);
        // ThemeMixerPanel writes this into <html lang>
        assert.equal(i18next.language, code);
      });
    }
  }

  it('shows the language without its region when there is no file for the region', async () => {
    await messagesFor('fr-CA');
    assert.equal(i18next.t('custom'), new Map(texts(readLocale('fr'))).get('custom'));
    assert.equal(i18next.resolvedLanguage, 'fr');
  });

  it('shows English for a language without a file and for a text a locale does not have', async () => {
    await messagesFor('xx');
    assert.equal(i18next.t('custom'), english.get('custom'));
    for (const code of codes.filter((name) => name !== 'en')) {
      const own = new Set(texts(readLocale(code)).map(([key]) => key));
      const missing = [...english].find(([key, text]) => !own.has(key) && !/{{|\$t\(/.test(text));
      if (!missing) continue;
      await messagesFor(code);
      assert.equal(i18next.t(missing[0]), missing[1], `${code}: ${missing[0]}`);
    }
  });
});
