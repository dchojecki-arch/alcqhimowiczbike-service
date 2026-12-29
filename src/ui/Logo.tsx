import { LOGO_NAME, LOGO_PATHS, LOGO_SIZE } from './logoPaths';

export const Logo = () => <svg viewBox={`0 0 ${LOGO_SIZE.width} ${LOGO_SIZE.height}`} width={LOGO_SIZE.width} height={LOGO_SIZE.height} role="img" aria-label={LOGO_NAME}>{LOGO_PATHS.map((p) => <path key={p.d} fill={p.fill} d={p.d} />)}</svg>;
