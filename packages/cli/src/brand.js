const isColorSupported =
  Boolean(process.stdout.isTTY) &&
  process.env.NO_COLOR === undefined &&
  process.env.TERM !== 'dumb';

const wrap = (code, text) => (isColorSupported ? `\x1b[${code}m${text}\x1b[0m` : String(text));

export const style = {
  bold: (text) => wrap('1', text),
  dim: (text) => wrap('2', text),
  blue: (text) => wrap('38;2;26;109;255', text),
  sky: (text) => wrap('38;2;110;168;255', text),
  cyan: (text) => wrap('38;2;56;189;248', text),
  green: (text) => wrap('38;2;16;185;129', text),
  amber: (text) => wrap('38;2;245;158;11', text),
  red: (text) => wrap('38;2;239;68;68', text),
};

export const CLI_NAME = 'mediarulez';
export const CLI_ALIAS = 'mr';
export const CLI_DISPLAY_NAME = 'Mediarulez CLI';
export const CLI_VERSION = '1.0.0';
export const CONFIG_DIR = '.mediarulez';
export const CONFIG_FILE = 'config.json';

export function renderBanner() {
  const badge = style.blue('◆');
  const title = style.bold(CLI_DISPLAY_NAME);
  const tag = style.dim(`v${CLI_VERSION} · Video, Image & Audio Downloader`);
  return `${badge} ${title}  ${tag}`;
}
