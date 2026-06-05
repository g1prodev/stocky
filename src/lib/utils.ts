import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const handleFormError = (errors: Record<string, string>) => {
  const firstErrorKey = Object.keys(errors)[0];
  if (!firstErrorKey) return;

  const element = document.getElementsByName(firstErrorKey)[0] as HTMLElement;
  if (element) {
    element.focus();
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  if ('vibrate' in navigator) {
    navigator.vibrate(200);
  }

  document.body.classList.add('animate-shake');
  setTimeout(() => {
    document.body.classList.remove('animate-shake');
  }, 500);
};
