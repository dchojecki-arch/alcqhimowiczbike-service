import { useEffect, useRef, useState } from 'react';

/** True od chwili, gdy element pierwszy raz pokaże się na ekranie. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null), [seen, setSeen] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setSeen(true); o.disconnect(); } }, { threshold: 0.2 });
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  return [ref, seen] as const;
}

/** Cyfry toczą się jak w liczniku kilometrów. Czytnik ekranu dostaje zwykły tekst. */
export function Roll({ children }: { children: string | number }) {
  const [ref, seen] = useSeen<HTMLSpanElement>(), text = String(children), chars = [...text];
  return (
    <span className="roll" ref={ref}>
      <span className="sr-only">{text}</span>
      <span className="roll-digits" aria-hidden="true">{chars.map((c, i) => {
        // Klucz liczony od końca: jedności zostają jednościami, gdy liczba zyska kolejną cyfrę.
        const place = chars.length - i, digit = /\d/.test(c);
        return digit ? <i key={`d${place}`} className="roll-digit" style={{ '--d': seen ? c : 0, '--place': Math.min(place, 6) } as React.CSSProperties} /> : <i key={`c${place}`} data-char={c} />;
      })}</span>
    </span>
  );
}
