import { useState } from 'react';
import { Plus, X } from '@phosphor-icons/react';

export default function FactChipsEditor({
  label,
  helper,
  items = [],
  placeholder = 'Add an item and press Enter',
  onChange,
  maxItems = 15,
}) {
  const [draft, setDraft] = useState('');

  const addItem = () => {
    const clean = draft.trim();
    if (!clean) return;
    if (items.length >= maxItems) return;
    if (items.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...items, clean]);
    setDraft('');
  };

  const removeItem = (target) => {
    onChange(items.filter((item) => item !== target));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addItem();
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-[13px] font-medium text-[#111827] dark:text-[#E5E7EB]">
          {label}
        </label>
        {helper && (
          <span className="text-[12px] text-[#6B7280] dark:text-[#9CA3AF]">{helper}</span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 min-h-[32px]">
        {items.length === 0 ? (
          <span className="text-[13px] text-[#6B7280] py-1">None added yet</span>
        ) : (
          items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] text-[12.5px] text-[#111827] dark:text-[#E5E7EB]"
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => removeItem(item)}
                aria-label={`Remove ${item} from ${label}`}
                className="text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] transition-colors rounded p-0.5"
              >
                <X size={11} weight="regular" />
              </button>
            </span>
          ))
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={`Add to ${label}`}
          className="flex-1 h-9 px-3 rounded-lg bg-white dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[13.5px] text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] hover:border-[#CBD2DF] dark:hover:border-[#363D4E] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none transition-colors"
        />
        <button
          type="button"
          onClick={addItem}
          disabled={!draft.trim() || items.length >= maxItems}
          className="h-9 px-3.5 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#1A1E28] hover:bg-[#F0F2F6] dark:hover:bg-[#252A36] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6] disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus size={13} weight="regular" />
          <span>Add</span>
        </button>
      </div>
    </div>
  );
}
