import { useMemo, useState } from 'react';
import {
  Instagram,
  Mail,
  MessageCircle,
  Phone,
  Search,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { Button, Input, Textarea } from '../ui';
import { cn } from '../../utils/cn';

/**
 * Searchable existing-or-new customer selector supporting identical customer names
 * and inline customer registration during order creation.
 */
export function CustomerSelector({
  customers = [],
  mode = 'existing',
  selectedCustomer = null,
  newCustomer,
  errors = {},
  onSelectExistingCustomer,
  onSwitchToNewCustomer,
  onSwitchToExistingMode,
  onChangeNewCustomer,
  disabled = false,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers.filter((c) => {
      const name = String(c.name || '').toLowerCase();
      const phone = String(c.phone || '').toLowerCase();
      const email = String(c.email || '').toLowerCase();
      const insta = String(c.instagramUsername || '').toLowerCase();
      return (
        name.includes(q) ||
        phone.includes(q) ||
        email.includes(q) ||
        insta.includes(q)
      );
    });
  }, [customers, searchQuery]);

  const handlePickExisting = (customer) => {
    onSelectExistingCustomer?.(customer);
    setSearchQuery('');
    setIsDropdownOpen(false);
  };

  const handleStartNewFromQuery = (prefillName = '') => {
    onSwitchToNewCustomer?.(prefillName);
    setIsDropdownOpen(false);
  };

  const trimmedQuery = searchQuery.trim();

  return (
    <div className="space-y-3">
      {/* Mode Switch Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-brand-primary">
          Customer Details <span className="text-brand-coral-strong">*</span>
        </span>
        <div className="inline-flex rounded-xl border border-brand-border bg-brand-bg/60 p-0.5 text-xs">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSwitchToExistingMode?.()}
            className={cn(
              'px-3 py-1 rounded-lg font-medium transition-colors',
              mode === 'existing'
                ? 'bg-white text-brand-teal shadow-xs'
                : 'text-brand-secondary hover:text-brand-primary'
            )}
          >
            Existing Customer
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleStartNewFromQuery(trimmedQuery)}
            className={cn(
              'inline-flex items-center gap-1 px-3 py-1 rounded-lg font-medium transition-colors',
              mode === 'new'
                ? 'bg-white text-brand-teal shadow-xs'
                : 'text-brand-secondary hover:text-brand-primary'
            )}
          >
            <UserPlus className="h-3.5 w-3.5" />
            New Customer
          </button>
        </div>
      </div>

      {mode === 'existing' ? (
        selectedCustomer ? (
          <div className="rounded-xl border border-[#B9DED6] bg-brand-mint/30 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-full bg-brand-teal text-white font-semibold text-xs flex items-center justify-center shrink-0">
                  <User className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-brand-primary truncate">
                    {selectedCustomer.name}
                  </p>
                  <p className="text-xs text-brand-secondary">
                    {(selectedCustomer.addresses?.length || 0)}{' '}
                    {(selectedCustomer.addresses?.length || 0) === 1
                      ? 'saved address'
                      : 'saved addresses'}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => {
                  onSelectExistingCustomer?.(null);
                  setSearchQuery('');
                  setIsDropdownOpen(true);
                }}
              >
                Change Customer
              </Button>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-brand-primary pt-1 border-t border-[#B9DED6]/60">
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-brand-teal" />
                {selectedCustomer.phone}
              </span>
              {selectedCustomer.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-brand-teal" />
                  {selectedCustomer.email}
                </span>
              )}
              {selectedCustomer.whatsappNumber && (
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="h-3.5 w-3.5 text-brand-teal" />
                  WA: {selectedCustomer.whatsappNumber}
                </span>
              )}
              {selectedCustomer.instagramUsername && (
                <span className="inline-flex items-center gap-1.5">
                  <Instagram className="h-3.5 w-3.5 text-brand-coral-text" />
                  {selectedCustomer.instagramUsername.startsWith('@')
                    ? selectedCustomer.instagramUsername
                    : `@${selectedCustomer.instagramUsername}`}
                </span>
              )}
            </div>
            {selectedCustomer.notes && (
              <p className="text-[11px] text-brand-secondary italic">
                Note: {selectedCustomer.notes}
              </p>
            )}
          </div>
        ) : (
          <div className="relative">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-brand-secondary"
                aria-hidden="true"
              />
              <input
                type="text"
                disabled={disabled}
                value={searchQuery}
                onFocus={() => setIsDropdownOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsDropdownOpen(true);
                }}
                placeholder="Search customer by name, phone, email, or @instagram..."
                aria-label="Search or add customer"
                className={cn(
                  'w-full h-10 rounded-control border bg-brand-card pl-9 pr-9 text-sm text-brand-ink',
                  'placeholder:text-brand-secondary/75 focus:outline-none focus:ring-2 focus:ring-brand-teal/25 focus:border-brand-teal',
                  errors.customerSelection ? 'border-semantic-error' : 'border-brand-border'
                )}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear customer search"
                  onClick={() => {
                    setSearchQuery('');
                    setIsDropdownOpen(true);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-brand-bg text-brand-secondary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {errors.customerSelection && (
              <p className="text-xs text-semantic-error font-medium mt-1">
                {errors.customerSelection}
              </p>
            )}

            {isDropdownOpen && (
              <div className="mt-1.5 rounded-xl border border-brand-border bg-white shadow-lg overflow-hidden z-20">
                <div className="max-h-60 overflow-y-auto divide-y divide-brand-border/60">
                  {filteredCustomers.length > 0 ? (
                    filteredCustomers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handlePickExisting(c)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-brand-mint/35 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-brand-primary truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-brand-secondary truncate">
                            {c.phone}
                            {c.email ? ` • ${c.email}` : ''}
                            {c.instagramUsername
                              ? ` • ${
                                  c.instagramUsername.startsWith('@')
                                    ? c.instagramUsername
                                    : `@${c.instagramUsername}`
                                }`
                              : ''}
                          </p>
                        </div>
                        <span className="text-[11px] font-medium text-brand-teal shrink-0">
                          {c.addresses?.length || 0}{' '}
                          {(c.addresses?.length || 0) === 1 ? 'addr' : 'addrs'}
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="px-3.5 py-3 text-xs text-brand-secondary">
                      No matching saved customers found
                      {trimmedQuery ? ` for "${trimmedQuery}".` : '.'}
                    </div>
                  )}
                </div>

                <div className="border-t border-brand-border bg-[#F4FAF8] p-2">
                  <button
                    type="button"
                    onClick={() => handleStartNewFromQuery(trimmedQuery)}
                    className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-brand-teal hover:bg-brand-mint/55 transition-colors flex items-center gap-2"
                  >
                    <UserPlus className="h-4 w-4 shrink-0" />
                    <span>
                      {trimmedQuery
                        ? `Add New Customer "${trimmedQuery}"`
                        : 'Add a New Customer Inline'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      ) : (
        /* Inline New Customer Registration Form */
        <div className="rounded-xl border border-[#B9DED6] bg-[#F7FBFA] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-brand-teal flex items-center gap-1.5">
              <UserPlus className="h-4 w-4" />
              New Customer Profile (saved automatically with this order)
            </p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSwitchToExistingMode?.()}
              className="text-xs font-medium text-brand-secondary hover:text-brand-primary underline"
            >
              Use existing instead
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Customer Name"
              required
              disabled={disabled}
              value={newCustomer.name}
              error={errors.name}
              placeholder="e.g. Meera Krishnan"
              onChange={(e) =>
                onChangeNewCustomer?.({ ...newCustomer, name: e.target.value })
              }
            />
            <Input
              label="Phone Number"
              required
              disabled={disabled}
              value={newCustomer.phone}
              error={errors.phone}
              placeholder="+91 98765 43210"
              onChange={(e) =>
                onChangeNewCustomer?.({ ...newCustomer, phone: e.target.value })
              }
            />
            <Input
              label="Email (Optional)"
              type="email"
              disabled={disabled}
              value={newCustomer.email}
              error={errors.email}
              placeholder="customer@example.com"
              onChange={(e) =>
                onChangeNewCustomer?.({ ...newCustomer, email: e.target.value })
              }
            />
            <Input
              label="WhatsApp Number (Optional)"
              disabled={disabled}
              value={newCustomer.whatsappNumber}
              error={errors.whatsappNumber}
              placeholder="+91 98765 43210"
              onChange={(e) =>
                onChangeNewCustomer?.({
                  ...newCustomer,
                  whatsappNumber: e.target.value,
                })
              }
            />
            <Input
              label="Instagram Username (Optional)"
              disabled={disabled}
              value={newCustomer.instagramUsername}
              placeholder="@handle"
              onChange={(e) =>
                onChangeNewCustomer?.({
                  ...newCustomer,
                  instagramUsername: e.target.value,
                })
              }
            />
          </div>

          <Textarea
            label="Customer Notes (Optional)"
            rows={2}
            disabled={disabled}
            value={newCustomer.notes}
            placeholder="Preferred packaging, allergies, or sizing preferences..."
            onChange={(e) =>
              onChangeNewCustomer?.({ ...newCustomer, notes: e.target.value })
            }
          />
        </div>
      )}
    </div>
  );
}
