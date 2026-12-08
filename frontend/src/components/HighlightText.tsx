import React from 'react';

interface HighlightTextProps {
  text: string;
  keywords: string[];
}

export const HighlightText: React.FC<HighlightTextProps> = ({ text, keywords }) => {
  if (!keywords || keywords.length === 0) {
    return <>{text}</>;
  }

  const escaped = [...keywords]
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  if (escaped.length === 0) return <>{text}</>;

  const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, idx) => {
        const isMatch = keywords.some((k) => k.toLowerCase() === part.toLowerCase());
        if (isMatch) {
          return (
            <mark
              key={idx}
              className="rounded bg-indigo-500/20 px-1 py-0.5 font-medium text-indigo-700 dark:bg-indigo-400/25 dark:text-indigo-200"
            >
              {part}
            </mark>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};
