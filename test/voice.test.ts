import assert from 'node:assert/strict';
import test from 'node:test';
import { pickVoice } from '../lib/voice.ts';

const voice = (name: string, lang = 'en-US', localService = true) => ({ name, lang, localService });
test('only natural local English voices are used', () => {
  const novelty = [voice('Albert'), voice('Bad News'), voice('Whisper'), voice('Zarvox')];
  assert.equal(pickVoice([...novelty, voice('Daniel', 'en-GB'), voice('Samantha')])?.name, 'Samantha');
  assert.equal(pickVoice([voice('Samantha'), voice('Ava'), voice('Ava (Premium)')])?.name, 'Ava (Premium)');
  assert.equal(pickVoice([...novelty, voice('Google US English', 'en-US', false), voice('Tom', 'de-DE')]), undefined);
});
