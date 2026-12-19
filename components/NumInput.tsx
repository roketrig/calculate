"use client";

import { useEffect, useRef, useState } from "react";
import { parseNum } from "@/lib/calc";

const show = (v: number | null | undefined) =>
  v === null || v === undefined ? "" : String(v).replace(".", ",");

/** Türkçe ondalık (virgül) kabul eden sayı kutusu. Yazarken değeri anında bildirir. */
export default function NumInput({
  value,
  onChange,
  className = "",
  placeholder,
  ...rest
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  className?: string;
  placeholder?: string;
  title?: string;
  id?: string;
  "aria-label"?: string;
}) {
  const [text, setText] = useState(show(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(show(value));
  }, [value]);

  return (
    <input
      inputMode="decimal"
      className={`inp num ${className}`}
      value={text}
      placeholder={placeholder}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onBlur={() => {
        focused.current = false;
        setText(show(value));
      }}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseNum(e.target.value));
      }}
      {...rest}
    />
  );
}
