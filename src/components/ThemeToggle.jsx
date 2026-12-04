import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
export function workspaceTheme() {
  try { return localStorage.getItem("bukzex:workspace-theme") === "light" ? "light" : "dark"; } catch { return "dark"; }
}
export default function ThemeToggle() {
  const [theme, setTheme] = useState(workspaceTheme);
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.bxTheme || workspaceTheme());
    window.addEventListener("bx-theme", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("bx-theme", sync); window.removeEventListener("storage", sync); };
  }, []);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.bxTheme = next;
    try { localStorage.setItem("bukzex:workspace-theme", next); } catch { /* session-only preference */ }
    setTheme(next);
    window.dispatchEvent(new Event("bx-theme"));
  }
  return <button type="button" className="bx-theme-toggle" onClick={toggle} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"}>{theme === "dark" ? <Sun size={18}/> : <Moon size={18}/>}</button>;
}
