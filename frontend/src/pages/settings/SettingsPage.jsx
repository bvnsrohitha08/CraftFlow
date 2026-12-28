import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  Globe,
  IndianRupee,
  Info,
  LogOut,
  MapPin,
  Palette,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import {
  useArtisanProfile,
  useUpdateArtisanProfileMutation,
  useUpdateOwnerAccountMutation,
} from '../../hooks/useArtisanProfile';
import {
  isValidEmailValue,
  isValidLogoStringValue,
  isValidPhoneValue,
  isValidWebsiteUrlValue,
} from '../../services/artisanProfileService';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  ErrorState,
  Input,
  Skeleton,
  StatusBadge,
  Textarea,
} from '../../components/ui';
import { cn } from '../../utils/cn';

const SETTINGS_SECTIONS = [
  { key: 'personal', label: 'Personal Profile', icon: User },
  { key: 'business', label: 'Business Profile', icon: Building2 },
  { key: 'contact', label: 'Address & Contact', icon: MapPin },
  { key: 'security', label: 'Account & Security', icon: Shield },
  { key: 'preferences', label: 'Preferences', icon: Sliders },
];

const profileToFormState = (profile) => ({
  businessName: profile?.businessName || '',
  craftCategory: profile?.craftCategory || '',
  businessDescription: profile?.businessDescription || '',
  businessLogo: profile?.businessLogo || '',
  contactEmail: profile?.contactEmail || '',
  contactPhone: profile?.contactPhone || '',
  address: profile?.address || '',
  city: profile?.city || '',
  state: profile?.state || '',
  postalCode: profile?.postalCode || '',
  country: profile?.country || '',
  instagram: profile?.socialLinks?.instagram || '',
  whatsapp: profile?.socialLinks?.whatsapp || '',
  facebook: profile?.socialLinks?.facebook || '',
  website: profile?.socialLinks?.website || '',
});

function SettingsSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" aria-busy="true" aria-label="Loading settings">
      <div className="lg:col-span-3 space-y-2">
        <Skeleton className="h-44 rounded-2xl" />
      </div>
      <div className="lg:col-span-9 space-y-4">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-44 rounded-2xl" />
      </div>
    </div>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, clearSession } = useAuth();
  const {
    profile,
    isLoadingProfile,
    isProfileError,
    profileError,
    refetchProfile,
  } = useArtisanProfile();

  const updateOwnerMutation = useUpdateOwnerAccountMutation();
  const updateProfileMutation = useUpdateArtisanProfileMutation();

  const [activeSection, setActiveSection] = useState('personal');
  const [pendingSectionSwitch, setPendingSectionSwitch] = useState(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  // Personal profile form state
  const [fullName, setFullName] = useState(user?.name || '');
  const [personalError, setPersonalError] = useState('');

  // Business + Address/Contact form state (backed by ArtisanProfile)
  const [bizForm, setBizForm] = useState(() => profileToFormState(profile));
  const [bizErrors, setBizErrors] = useState({});

  useEffect(() => {
    setFullName(user?.name || '');
    setPersonalError('');
  }, [user?.id, user?.name]);

  useEffect(() => {
    if (!profile) return;
    setBizForm(profileToFormState(profile));
    setBizErrors({});
  }, [profile]);

  const savedBizBaseline = useMemo(() => profileToFormState(profile), [profile]);

  const isPersonalDirty = fullName.trim() !== String(user?.name || '').trim();
  const isBusinessDirty = useMemo(() => {
    if (!profile) return false;
    return [
      'businessName',
      'craftCategory',
      'businessDescription',
      'businessLogo',
      'instagram',
      'whatsapp',
      'facebook',
      'website',
    ].some((k) => String(bizForm[k] || '').trim() !== String(savedBizBaseline[k] || '').trim());
  }, [profile, bizForm, savedBizBaseline]);

  const isContactDirty = useMemo(() => {
    if (!profile) return false;
    return [
      'contactEmail',
      'contactPhone',
      'address',
      'city',
      'state',
      'postalCode',
      'country',
    ].some((k) => String(bizForm[k] || '').trim() !== String(savedBizBaseline[k] || '').trim());
  }, [profile, bizForm, savedBizBaseline]);

  const isCurrentSectionDirty =
    (activeSection === 'personal' && isPersonalDirty) ||
    (activeSection === 'business' && isBusinessDirty) ||
    (activeSection === 'contact' && isContactDirty);

  const hasAnyUnsavedChanges = isPersonalDirty || isBusinessDirty || isContactDirty;

  // Browser-level unsaved changes warning
  useEffect(() => {
    if (!hasAnyUnsavedChanges) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasAnyUnsavedChanges]);

  const handleSelectSection = (nextKey) => {
    if (nextKey === activeSection) return;
    if (isCurrentSectionDirty) {
      setPendingSectionSwitch(nextKey);
      return;
    }
    setActiveSection(nextKey);
  };

  const resetCurrentSection = () => {
    if (activeSection === 'personal') {
      setFullName(user?.name || '');
      setPersonalError('');
    } else if (activeSection === 'business' || activeSection === 'contact') {
      setBizForm(savedBizBaseline);
      setBizErrors({});
    }
  };

  const handleConfirmDiscardAndSwitch = () => {
    resetCurrentSection();
    if (pendingSectionSwitch) {
      setActiveSection(pendingSectionSwitch);
    }
    setPendingSectionSwitch(null);
  };

  const handleSavePersonal = async (e) => {
    e.preventDefault();
    if (updateOwnerMutation.isPending) return;
    setPersonalError('');

    const trimmed = fullName.trim();
    if (!trimmed) {
      setPersonalError('Full name is required.');
      return;
    }
    if (trimmed.length > 100) {
      setPersonalError('Full name must be 100 characters or fewer.');
      return;
    }

    try {
      await updateOwnerMutation.mutateAsync({ name: trimmed });
      toast.success('Personal profile updated.');
    } catch (err) {
      const msg = err?.message || 'Unable to update personal profile.';
      setPersonalError(msg);
      toast.error(msg);
    }
  };

  const handleSaveBusinessOrContact = async (e, mode) => {
    e.preventDefault();
    if (updateProfileMutation.isPending || !profile) return;

    const nextErrors = {};
    if (mode === 'business') {
      if (!bizForm.businessName.trim()) {
        nextErrors.businessName = 'Business or studio name is required.';
      }
      if (!bizForm.craftCategory.trim()) {
        nextErrors.craftCategory = 'Craft category is required.';
      }
      if (bizForm.website.trim() && !isValidWebsiteUrlValue(bizForm.website)) {
        nextErrors.website = 'Enter a valid http(s) website URL.';
      }
      if (bizForm.businessLogo.trim() && !isValidLogoStringValue(bizForm.businessLogo)) {
        nextErrors.businessLogo = 'Enter a valid image URL or relative /images/ path.';
      }
    } else if (mode === 'contact') {
      if (bizForm.contactEmail.trim() && !isValidEmailValue(bizForm.contactEmail)) {
        nextErrors.contactEmail = 'Please provide a valid contact email address.';
      }
      if (bizForm.contactPhone.trim() && !isValidPhoneValue(bizForm.contactPhone)) {
        nextErrors.contactPhone = 'Please provide a valid contact phone number (7–15 digits).';
      }
    }

    setBizErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    try {
      await updateProfileMutation.mutateAsync(bizForm);
      toast.success(
        mode === 'business'
          ? 'Business profile updated.'
          : 'Business address & contact details updated.'
      );
    } catch (err) {
      const msg = err?.message || 'Unable to update business profile.';
      setBizErrors({ form: msg });
      toast.error(msg);
    }
  };

  const handleConfirmSignOut = () => {
    setShowSignOutConfirm(false);
    queryClient.clear();
    clearSession();
    toast.success('You have been signed out.');
    navigate(ROUTES.SIGN_IN, { replace: true });
  };

  if (isLoadingProfile && !profile) {
    return <SettingsSkeleton />;
  }

  if (isProfileError && !profile) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Unable to load Workspace Settings"
          message={profileError?.message || 'Could not retrieve your artisan profile.'}
          onRetry={() => void refetchProfile()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        {/* Left Settings Section Navigation */}
        <nav
          aria-label="Settings sections"
          className="lg:col-span-3 bg-brand-card rounded-2xl border border-brand-border p-2.5 shadow-card flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible min-w-0"
        >
          {SETTINGS_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const isActive = activeSection === sec.key;
            const hasDot =
              (sec.key === 'personal' && isPersonalDirty) ||
              (sec.key === 'business' && isBusinessDirty) ||
              (sec.key === 'contact' && isContactDirty);

            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => handleSelectSection(sec.key)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 lg:w-full text-left',
                  isActive
                    ? 'bg-brand-teal text-white shadow-sm'
                    : 'text-brand-ink hover:bg-brand-mint-subtle'
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{sec.label}</span>
                </span>
                {hasDot && (
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full shrink-0',
                      isActive ? 'bg-white' : 'bg-[#E5836B]'
                    )}
                    aria-label="Unsaved changes"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Section Content */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          {/* SECTION 1: Personal Profile */}
          {activeSection === 'personal' && (
            <Card className="min-w-0 overflow-hidden">
              <CardHeader>
                <CardTitle>Personal Profile</CardTitle>
                <CardDescription>
                  Manage your artisan owner display name. Updates reflect immediately in the workspace header and dashboard greeting.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSavePersonal} className="space-y-4">
                  {personalError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-[#B02A1E]"
                    >
                      {personalError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      id="settings-full-name"
                      name="fullName"
                      label="Full Name"
                      required
                      maxLength={100}
                      disabled={updateOwnerMutation.isPending}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (personalError) setPersonalError('');
                      }}
                      placeholder="Your full name"
                    />
                    <Input
                      id="settings-registered-email"
                      name="registeredEmail"
                      label="Registered Email Address"
                      type="email"
                      disabled
                      value={user?.email || ''}
                      hint="Registered login email cannot be changed in-app."
                    />
                  </div>

                  <div className="rounded-xl border border-brand-border bg-brand-subtle p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-brand-ink">Account Role</p>
                      <p className="text-brand-secondary">
                        CraftFlow Artisan Owner (full studio access)
                      </p>
                    </div>
                    <StatusBadge status="COMPLETED" label="Active OWNER" size="sm" />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-brand-border">
                    <span className="text-xs text-brand-secondary">
                      {isPersonalDirty ? 'You have unsaved changes.' : 'All changes saved.'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        disabled={!isPersonalDirty || updateOwnerMutation.isPending}
                        onClick={resetCurrentSection}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        leftIcon={<Save className="h-4 w-4" />}
                        disabled={!isPersonalDirty}
                        loading={updateOwnerMutation.isPending}
                      >
                        Save Changes
                      </Button>
                    </div>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* SECTION 2: Business Profile */}
          {activeSection === 'business' && (
            <Card className="min-w-0 overflow-hidden">
              <CardHeader>
                <CardTitle>Business Profile</CardTitle>
                <CardDescription>
                  Update your studio identity, craft category, description, and public social links. Existing historical order snapshots remain untouched.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => void handleSaveBusinessOrContact(e, 'business')}
                  className="space-y-4"
                >
                  {bizErrors.form && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-[#B02A1E]"
                    >
                      {bizErrors.form}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      id="settings-business-name"
                      name="businessName"
                      label="Business / Studio Name"
                      required
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.businessName}
                      error={bizErrors.businessName}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, businessName: e.target.value }))
                      }
                      placeholder="e.g. Meera Clay Studio"
                    />
                    <Input
                      id="settings-craft-category"
                      name="craftCategory"
                      label="Craft Category"
                      required
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.craftCategory}
                      error={bizErrors.craftCategory}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, craftCategory: e.target.value }))
                      }
                      placeholder="e.g. Pottery, Embroidery, Weaving, Handmade Jewellery"
                    />
                  </div>

                  <Textarea
                    id="settings-business-description"
                    name="businessDescription"
                    label="Studio Description (Optional)"
                    rows={3}
                    disabled={updateProfileMutation.isPending}
                    value={bizForm.businessDescription}
                    onChange={(e) =>
                      setBizForm((prev) => ({
                        ...prev,
                        businessDescription: e.target.value,
                      }))
                    }
                    placeholder="Briefly describe your craft specialty and custom-order focus..."
                  />

                  <Input
                    id="settings-business-logo"
                    name="businessLogo"
                    label="Business Logo URL or Path (Optional)"
                    disabled={updateProfileMutation.isPending}
                    value={bizForm.businessLogo}
                    error={bizErrors.businessLogo}
                    onChange={(e) =>
                      setBizForm((prev) => ({ ...prev, businessLogo: e.target.value }))
                    }
                    placeholder="https://... or /images/studio-logo.png"
                  />

                  <div className="pt-2 border-t border-brand-border space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-brand-secondary">
                      Social &amp; Storefront Links (Optional)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        id="settings-social-instagram"
                        name="instagram"
                        label="Instagram Handle / URL"
                        disabled={updateProfileMutation.isPending}
                        value={bizForm.instagram}
                        onChange={(e) =>
                          setBizForm((prev) => ({ ...prev, instagram: e.target.value }))
                        }
                        placeholder="@yourstudio"
                      />
                      <Input
                        id="settings-social-whatsapp"
                        name="whatsapp"
                        label="WhatsApp Business Number"
                        disabled={updateProfileMutation.isPending}
                        value={bizForm.whatsapp}
                        onChange={(e) =>
                          setBizForm((prev) => ({ ...prev, whatsapp: e.target.value }))
                        }
                        placeholder="+91 98765 43210"
                      />
                      <Input
                        id="settings-social-facebook"
                        name="facebook"
                        label="Facebook Page"
                        disabled={updateProfileMutation.isPending}
                        value={bizForm.facebook}
                        onChange={(e) =>
                          setBizForm((prev) => ({ ...prev, facebook: e.target.value }))
                        }
                        placeholder="facebook.com/yourstudio"
                      />
                      <Input
                        id="settings-social-website"
                        name="website"
                        label="Website URL"
                        disabled={updateProfileMutation.isPending}
                        value={bizForm.website}
                        error={bizErrors.website}
                        onChange={(e) =>
                          setBizForm((prev) => ({ ...prev, website: e.target.value }))
                        }
                        placeholder="https://yourstudio.in"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-brand-border">
                    <span className="text-xs text-brand-secondary">
                      {isBusinessDirty ? 'You have unsaved changes.' : 'All changes saved.'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        disabled={!isBusinessDirty || updateProfileMutation.isPending}
                        onClick={resetCurrentSection}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        leftIcon={<Save className="h-4 w-4" />}
                        disabled={!isBusinessDirty}
                        loading={updateProfileMutation.isPending}
                      >
                        Save Changes
                      </Button>
                    </div>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* SECTION 3: Business Address & Contact Information */}
          {activeSection === 'contact' && (
            <Card className="min-w-0 overflow-hidden">
              <CardHeader>
                <CardTitle>Business Address &amp; Contact Information</CardTitle>
                <CardDescription>
                  Maintain your studio contact email, phone number, and workshop location. Updating these fields will not alter existing customer addresses or order snapshots.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => void handleSaveBusinessOrContact(e, 'contact')}
                  className="space-y-4"
                >
                  {bizErrors.form && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-[#B02A1E]"
                    >
                      {bizErrors.form}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      id="settings-contact-email"
                      name="contactEmail"
                      label="Business Contact Email"
                      type="email"
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.contactEmail}
                      error={bizErrors.contactEmail}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, contactEmail: e.target.value }))
                      }
                      placeholder="studio@example.com"
                    />
                    <Input
                      id="settings-contact-phone"
                      name="contactPhone"
                      label="Business Contact Phone"
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.contactPhone}
                      error={bizErrors.contactPhone}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, contactPhone: e.target.value }))
                      }
                      placeholder="+91 98765 43210"
                    />
                  </div>

                  <Input
                    id="settings-address"
                    name="address"
                    label="Studio Street Address"
                    disabled={updateProfileMutation.isPending}
                    value={bizForm.address}
                    onChange={(e) =>
                      setBizForm((prev) => ({ ...prev, address: e.target.value }))
                    }
                    placeholder="Street, building, or studio landmark"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      id="settings-city"
                      name="city"
                      label="City"
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.city}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, city: e.target.value }))
                      }
                      placeholder="e.g. Jaipur"
                    />
                    <Input
                      id="settings-state"
                      name="state"
                      label="State / Region"
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.state}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, state: e.target.value }))
                      }
                      placeholder="e.g. Rajasthan"
                    />
                    <Input
                      id="settings-postal-code"
                      name="postalCode"
                      label="Postal Code"
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.postalCode}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, postalCode: e.target.value }))
                      }
                      placeholder="e.g. 302001"
                    />
                    <Input
                      id="settings-country"
                      name="country"
                      label="Country"
                      disabled={updateProfileMutation.isPending}
                      value={bizForm.country}
                      onChange={(e) =>
                        setBizForm((prev) => ({ ...prev, country: e.target.value }))
                      }
                      placeholder="e.g. India"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-brand-border">
                    <span className="text-xs text-brand-secondary">
                      {isContactDirty ? 'You have unsaved changes.' : 'All changes saved.'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        disabled={!isContactDirty || updateProfileMutation.isPending}
                        onClick={resetCurrentSection}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        leftIcon={<Save className="h-4 w-4" />}
                        disabled={!isContactDirty}
                        loading={updateProfileMutation.isPending}
                      >
                        Save Changes
                      </Button>
                    </div>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* SECTION 4: Account & Security */}
          {activeSection === 'security' && (
            <div className="space-y-4">
              <Card className="min-w-0 overflow-hidden">
                <CardHeader>
                  <CardTitle>Session &amp; Account Security</CardTitle>
                  <CardDescription>
                    Review your active authenticated owner session and sign out safely.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="rounded-xl border border-brand-border bg-brand-subtle p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-brand-ink text-sm">
                        {user?.name || 'Artisan Owner'}
                      </span>
                      <StatusBadge status="COMPLETED" label="Authenticated Session" size="sm" />
                    </div>
                    <p className="text-brand-secondary">
                      Signed in as <strong className="text-brand-ink">{user?.email}</strong> · Role:{' '}
                      <strong className="text-brand-ink">{user?.role || 'OWNER'}</strong>
                    </p>
                  </div>

                  <div className="rounded-xl border border-brand-border bg-brand-bg/50 p-4 flex items-start gap-3">
                    <Info className="h-4 w-4 text-brand-teal shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-semibold text-brand-ink">
                        Password &amp; Login Email Changes
                      </p>
                      <p className="text-brand-secondary leading-relaxed">
                        Self-service password updates and login email modifications are not currently enabled on the CraftFlow backend API. Your password is stored securely with bcrypt hashing and is never exposed to the browser.
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-brand-border flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-brand-ink text-sm">Sign Out</p>
                      <p className="text-brand-secondary">
                        Clears your local authentication token and all cached workspace data.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      leftIcon={<LogOut className="h-4 w-4" />}
                      onClick={() => setShowSignOutConfirm(true)}
                    >
                      Sign Out
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* SECTION 5: Preferences (Read-only enforced studio defaults) */}
          {activeSection === 'preferences' && (
            <Card className="min-w-0 overflow-hidden">
              <CardHeader>
                <CardTitle>Studio Regional &amp; Workspace Preferences</CardTitle>
                <CardDescription>
                  CraftFlow enforces consistent regional, currency, and reminder defaults across all orders, finances, calendar schedules, and notifications.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div className="rounded-xl border border-brand-border bg-brand-bg/50 p-3.5 flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
                      <IndianRupee className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-semibold text-brand-ink">Currency</p>
                      <p className="text-brand-secondary mt-0.5">
                        INR (₹ — Indian Rupee, exact paise precision)
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-brand-border bg-brand-bg/50 p-3.5 flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
                      <Globe className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-semibold text-brand-ink">Studio Timezone</p>
                      <p className="text-brand-secondary mt-0.5">
                        Asia/Kolkata (IST, UTC+05:30)
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-brand-border bg-brand-bg/50 p-3.5 flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
                      <Calendar className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-semibold text-brand-ink">Date Format</p>
                      <p className="text-brand-secondary mt-0.5">
                        DD MMM YYYY (en-IN) · Week starts Monday
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-brand-border bg-brand-bg/50 p-3.5 flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-[#FCEBE5] text-[#B8442F] flex items-center justify-center shrink-0">
                      <Palette className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-semibold text-brand-ink">Workspace Appearance</p>
                      <p className="text-brand-secondary mt-0.5">
                        Modern Teal &amp; Coral (Light Mode)
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-brand-border bg-brand-subtle p-4 flex items-start gap-3 text-xs">
                  <span className="h-9 w-9 rounded-lg bg-brand-card border border-brand-border text-brand-teal flex items-center justify-center shrink-0">
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-brand-ink">
                        In-App Smart Reminder Scheduler
                      </p>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F7A5A]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Active
                      </span>
                    </div>
                    <p className="text-brand-secondary leading-relaxed">
                      Automatically reconciles in-app reminders for order deadlines (7/3/1/0 days &amp; overdue), payment due dates, and scheduled customer pickups. Per-type reminder toggles are managed centrally by the backend scheduler.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Unsaved Changes Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={Boolean(pendingSectionSwitch)}
        onClose={() => setPendingSectionSwitch(null)}
        onConfirm={handleConfirmDiscardAndSwitch}
        title="Discard Unsaved Changes?"
        message="You have unsaved edits in this settings section. Switching sections now will discard your unsaved changes."
        confirmLabel="Discard & Switch"
        variant="danger"
      />

      {/* Sign Out Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={showSignOutConfirm}
        onClose={() => setShowSignOutConfirm(false)}
        onConfirm={handleConfirmSignOut}
        title="Sign Out of CraftFlow?"
        message="This will end your current session, clear cached workspace data, and return you to the Sign In screen."
        confirmLabel="Sign Out"
        variant="danger"
      />
    </div>
  );
}
