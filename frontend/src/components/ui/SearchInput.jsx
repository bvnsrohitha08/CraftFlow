import { useId } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../utils/cn';

export function SearchInput({
  id,
  name,
  value = '',
  onChange,
  onClear,
  placeholder = 'Search...',
  ariaLabel = 'Search',
  className = '',
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const inputName = name || inputId;

  const handleKeyDown = (e) => {
    if (e.key === 'Escape' && value && onClear) {
      e.stopPropagation();
      onClear();
    }
  };

  return (
    <div className={cn('relative flex items-center w-full', className)}>
      <Search
        className="pointer-events-none absolute left-3.5 h-4 w-4 text-brand-muted"
        aria-hidden="true"
      />
      <input
        id={inputId}
        name={inputName}
        type="text"
        role="searchbox"
        value={value}
        onChange={onChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={cn(
          'w-full h-10 rounded-full border border-brand-border bg-brand-card pl-10 pr-9 text-sm text-[#263D3B]',
          'placeholder:text-[#5B706A] transition-colors duration-150',
          'focus:outline-none focus:ring-2 focus:ring-brand-teal/25 focus:border-brand-teal'
        )}
        {...props}
      />
      {value && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-2.5 p-1 rounded-full text-brand-muted hover:text-brand-ink hover:bg-brand-mint-subtle transition-colors"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
