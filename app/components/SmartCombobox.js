'use client';

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { matchesSmartVietnamese } from '../lib/textUtils';

function normalizeOption(opt) {
  if (typeof opt === 'string') {
    return { value: opt, label: opt };
  }
  return {
    value: String(opt?.value ?? ''),
    label: String(opt?.label ?? opt?.value ?? ''),
    icon: opt?.icon || '',
    sublabel: opt?.sublabel || '',
  };
}

export default function SmartCombobox({
  options = [],
  value = '',
  onChange,
  placeholder = 'Chọn hoặc nhập để tìm...',
  allowCustom = true,
  emptyOptionLabel = '',
  emptyText = 'Không tìm thấy kết quả phù hợp',
  required = false,
  disabled = false,
  id,
  className = '',
  inputClassName = '',
  prefixIcon = '',
  compact = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isTypingFilter, setIsTypingFilter] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [menuStyle, setMenuStyle] = useState(null);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const menuRef = useRef(null);

  const normalizedOptions = useMemo(() => {
    const base = (options || []).map(normalizeOption);
    if (!allowCustom && emptyOptionLabel) {
      return [{ value: '', label: emptyOptionLabel }, ...base];
    }
    return base;
  }, [options, allowCustom, emptyOptionLabel]);

  const selectedOption = useMemo(
    () => normalizedOptions.find((o) => o.value === String(value ?? '')),
    [normalizedOptions, value]
  );

  // Text shown inside input
  const displayValue = useMemo(() => {
    if (allowCustom) {
      return isTypingFilter ? searchQuery : String(value ?? '');
    }
    if (isOpen) return searchQuery;
    return selectedOption ? selectedOption.label : '';
  }, [allowCustom, isTypingFilter, searchQuery, value, isOpen, selectedOption]);

  // Filter options only while user actively types a search query
  const activeFilterText = isTypingFilter ? searchQuery : '';

  const filteredOptions = useMemo(() => {
    if (!activeFilterText.trim()) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) =>
        matchesSmartVietnamese(opt.label, activeFilterText) ||
        (opt.sublabel && matchesSmartVietnamese(opt.sublabel, activeFilterText))
    );
  }, [normalizedOptions, activeFilterText]);

  const updatePosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(280, openUpward ? spaceAbove : spaceBelow));

    setMenuStyle({
      position: 'fixed',
      left: `${rect.left}px`,
      width: `${Math.max(rect.width, 220)}px`,
      maxHeight: `${maxHeight}px`,
      ...(openUpward
        ? { bottom: `${viewportH - rect.top + 4}px`, top: 'auto' }
        : { top: `${rect.bottom + 4}px`, bottom: 'auto' }),
      zIndex: 3000,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const handleReposition = () => updatePosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [isOpen, updatePosition]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e) => {
      if (
        containerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setIsOpen(false);
      setSearchQuery('');
      setIsTypingFilter(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const openMenu = () => {
    if (disabled) return;
    setIsOpen(true);
    setSearchQuery('');
    setIsTypingFilter(false);
    const currentIdx = normalizedOptions.findIndex((o) => o.value === String(value ?? ''));
    setHighlightedIdx(currentIdx >= 0 ? currentIdx : 0);
  };

  const selectOption = (opt) => {
    onChange?.(opt.value);
    setIsOpen(false);
    setSearchQuery('');
    setIsTypingFilter(false);
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    if (!isOpen) setIsOpen(true);
    setIsTypingFilter(true);
    setSearchQuery(val);
    setHighlightedIdx(0);
    if (allowCustom) {
      onChange?.(val);
    }
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange?.('');
    setSearchQuery('');
    setIsTypingFilter(false);
    setHighlightedIdx(0);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
        return;
      }
      setHighlightedIdx((prev) =>
        filteredOptions.length === 0 ? 0 : (prev + 1) % filteredOptions.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
        return;
      }
      setHighlightedIdx((prev) =>
        filteredOptions.length === 0
          ? 0
          : (prev - 1 + filteredOptions.length) % filteredOptions.length
      );
    } else if (e.key === 'Enter' && isOpen) {
      if (filteredOptions[highlightedIdx]) {
        e.preventDefault();
        selectOption(filteredOptions[highlightedIdx]);
      } else if (allowCustom) {
        setIsOpen(false);
        setIsTypingFilter(false);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setSearchQuery('');
      setIsTypingFilter(false);
    }
  };

  const showClear = !disabled && (allowCustom ? Boolean(value || searchQuery) : Boolean(value || searchQuery));

  const menuNode =
    isOpen && menuStyle && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            className="smart-combobox-menu"
            style={menuStyle}
            role="listbox"
          >
            {filteredOptions.length === 0 ? (
              <div className="smart-combobox-empty">
                {allowCustom && activeFilterText.trim()
                  ? `Dùng giá trị tự nhập: "${activeFilterText.trim()}"`
                  : emptyText}
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === String(value ?? '');
                const isHighlighted = idx === highlightedIdx;
                return (
                  <button
                    key={`${opt.value}__${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`smart-combobox-option ${isSelected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectOption(opt);
                    }}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                  >
                    {opt.icon && <span className="smart-combobox-opt-icon">{opt.icon}</span>}
                    <span className="smart-combobox-opt-text">
                      <span className="smart-combobox-opt-label">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="smart-combobox-opt-sub">{opt.sublabel}</span>
                      )}
                    </span>
                    {isSelected && <span className="smart-combobox-check">✓</span>}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={containerRef}
      className={`smart-combobox ${compact ? 'smart-combobox-compact' : ''} ${disabled ? 'is-disabled' : ''} ${isOpen ? 'is-open' : ''} ${className}`}
    >
      {prefixIcon && <span className="smart-combobox-prefix">{prefixIcon}</span>}
      <input
        ref={inputRef}
        id={id}
        type="text"
        className={`form-input smart-combobox-input ${prefixIcon ? 'has-prefix' : ''} ${inputClassName}`}
        value={displayValue}
        placeholder={
          !allowCustom && isOpen && selectedOption
            ? selectedOption.label
            : placeholder
        }
        required={required && !allowCustom ? !value : required}
        disabled={disabled}
        autoComplete="off"
        onFocus={openMenu}
        onClick={() => !isOpen && openMenu()}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
      />
      <div className="smart-combobox-actions">
        {showClear && (
          <button
            type="button"
            className="smart-combobox-clear"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            title="Xóa lựa chọn"
            tabIndex={-1}
          >
            ✕
          </button>
        )}
        <button
          type="button"
          className="smart-combobox-toggle"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setSearchQuery('');
              setIsTypingFilter(false);
            } else {
              openMenu();
              inputRef.current?.focus();
            }
          }}
          disabled={disabled}
          tabIndex={-1}
          aria-label="Mở danh sách"
        >
          ▾
        </button>
      </div>
      {menuNode}
    </div>
  );
}
