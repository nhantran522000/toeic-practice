// Systems list novelty and robotic voices first (Albert, Bad News, Zarvox), so only voices known to sound natural are used.
const NATURAL = ['Ava', 'Zoe', 'Allison', 'Evan', 'Nathan', 'Joelle', 'Susan', 'Tom', 'Samantha', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Zira', 'Daniel', 'Karen'];

/** The best installed voice, or undefined when silence is better. Online voices are skipped: they fail offline and send the text away. */
export function pickVoice<V extends { name: string; lang: string; localService: boolean }>(voices: V[]): V | undefined {
  const usable = voices.filter((v) => v.localService && v.lang.startsWith('en'));
  for (const name of NATURAL) {
    const matches = usable.filter((v) => v.name === name || v.name.startsWith(`${name} `));
    if (matches.length) return matches.find((v) => /premium|enhanced/i.test(v.name)) ?? matches[0];
  }
}
