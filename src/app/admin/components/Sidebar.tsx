'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Box,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Collapse,
  useMediaQuery,
  useTheme,
  IconButton,
  Divider,
  Button,
  Typography,
} from '@mui/material';
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd';
import { IconMessage2,
  IconToolsKitchen2,
  IconPackage,
  IconCategory,
  IconCalendarEvent,
  IconMapPin,
  IconShoppingCart,
  IconChartBar,
  IconUsers,
  IconUserShield,
  IconCoin,
  IconChevronDown,
  IconChevronRight,
  IconX,
  IconChefHat,
  IconShoppingCartPlus,
  IconShoppingCartOff,
  IconBell,
  IconBook,
  IconDeviceMobile,
  IconUserCheck,
  IconPhoto,
  IconSpeakerphone, IconGripVertical, IconArrowsSort, IconLayoutDashboard, IconSoup, IconListDetails, IconSortDescending } from '@tabler/icons-react';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { applySidebarOrder, entryKey, isDefaultSidebarOrder, moveSidebarEntry, sidebarOrderOf } from '@/utils/sidebarOrder';

const ORDER_STORAGE = 'admin_sidebar_order';
const PREFS_API = '/api/admin/preferences/table';

interface NavItem {
  title: string;
  /** Missing on a group header: it only opens and closes its list */
  href?: string;
  icon: React.ComponentType<any>;
  children?: NavItem[];
}

/**
 * The admin menu: Order (incl. Abandoned Checkout), Marketing (Communication and Banners), Reporting (Dashboard first: the page admins land on), Manage Days,
 * Mobile App, Food Catalog, User Administration, Understanding Admin and, last, Delivery Zones. Pages that are no longer in the menu (the old stats dashboard at
 * /admin/stats-dashboard, Modifiers) still work when opened by their address.
 */
const adminNavItems: NavItem[] = [
  {
    title: 'Order',
    icon: IconShoppingCart,
    children: [
      { title: 'Order', href: '/admin/orders', icon: IconShoppingCart },
      { title: 'Create Offline Order', href: '/admin/create-order', icon: IconShoppingCartPlus },
      { title: 'Abandoned Checkout', href: '/admin/abandoned-checkouts', icon: IconShoppingCartOff },
      { title: 'Store Credit', href: '/admin/store-credit', icon: IconCoin },
    ],
  },
  {
    title: 'Marketing',
    icon: IconSpeakerphone,
    children: [
      { title: 'Communication (BETA)', href: '/admin/communication', icon: IconSpeakerphone },
      { title: 'Banners', href: '/admin/banners', icon: IconPhoto },
    ],
  },
  {
    title: 'Reporting',
    icon: IconChartBar,
    children: [
      { title: 'Dashboard', href: '/admin/dashboard', icon: IconLayoutDashboard },
      { title: 'Kitchen Dashboard', href: '/admin/kitchen-dashboard', icon: IconChefHat },
      { title: 'Kitchen Report', href: '/admin/reports/kitchen', icon: IconToolsKitchen2 },
      { title: 'Packing Report', href: '/admin/reports/packing', icon: IconPackage },
      { title: '(OLD) Ordered Items', href: '/admin/reports/ordered-items', icon: IconShoppingCart },
      { title: '(OLD) Delivery Report', href: '/admin/reports/delivery', icon: IconMapPin },
    ],
  },
  {
    title: 'Manage Days',
    href: '/admin/manage-days',
    icon: IconCalendarEvent,
  },
  {
    title: 'Mobile App',
    icon: IconDeviceMobile,
    children: [
      { title: 'Push Notification', href: '/admin/notifications', icon: IconBell },
      { title: 'App Customers', href: '/admin/app-customers', icon: IconUserCheck },
      { title: 'Welcome Msg', href: '/admin/welcome-message', icon: IconMessage2 },
    ],
  },
  {
    title: 'Food Catalog',
    icon: IconToolsKitchen2,
    children: [
      { title: 'Food Items', href: '/admin/food-items', icon: IconToolsKitchen2 },
      { title: 'Food Category', href: '/admin/food-category', icon: IconCategory },
      { title: 'Menu Builder', href: '/admin/menu-builder', icon: IconListDetails },
      { title: 'Menu Item Sequence', href: '/admin/menu-item-sequence', icon: IconSortDescending },
      { title: 'Recipe Items', href: '/admin/recipe-items', icon: IconSoup },
    ],
  },
  {
    title: 'User Administration',
    icon: IconUsers,
    children: [
      { title: 'All Users', href: '/admin/all-users', icon: IconUsers },
      { title: 'Admin Users', href: '/admin/admin-users', icon: IconUserShield },
    ],
  },
  {
    title: 'Understanding Admin',
    href: '/admin/understanding-admin',
    icon: IconBook,
  },
  {
    title: 'Delivery Zones',
    href: '/admin/min-cart-value',
    icon: IconMapPin,
  },
];

/** A packer's menu: three entries, nothing else */
const packerNavItems: NavItem[] = [
  { title: 'Orders', href: '/admin/orders', icon: IconShoppingCart },
  { title: 'Kitchen Dashboard', href: '/admin/kitchen-dashboard', icon: IconChefHat },
  { title: 'Packing Report', href: '/admin/reports/packing', icon: IconPackage },
];

interface SidebarProps {
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export default function Sidebar({ mobileOpen, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { user, token } = useAuth();
  const isPacker = user?.role === 'PACKER';

  // Each admin's own menu order: shown at once from this browser, then the copy saved in their account wins
  const storageKey = user?.id ? `${ORDER_STORAGE}:${user.id}` : '';
  const [savedOrder, setSavedOrder] = useState<string[]>([]);
  const [arranging, setArranging] = useState(false);
  const [saveNote, setSaveNote] = useState('');
  useEffect(() => {
    if (isPacker || !storageKey) return;
    try {
      const local = JSON.parse(window.localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(local)) setSavedOrder(local.filter((k) => typeof k === 'string'));
    } catch {
      /* no browser copy */
    }
    if (!token) return;
    let cancelled = false;
    fetch(`${PREFS_API}?table=sidebar`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j) return;
        const order: string[] = j.data?.columns?.order ?? [];
        setSavedOrder(order);
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(order));
        } catch {
          /* storage blocked */
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isPacker, storageKey, token]);

  const navItems = useMemo(() => (isPacker ? packerNavItems : applySidebarOrder(adminNavItems, savedOrder)), [isPacker, savedOrder]);

  const persistOrder = useCallback(
    async (arranged: NavItem[]) => {
      const order = isDefaultSidebarOrder(adminNavItems, arranged) ? [] : sidebarOrderOf(arranged);
      setSavedOrder(order);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(order));
      } catch {
        /* storage blocked */
      }
      if (!token) return;
      setSaveNote('Saving…');
      try {
        const res = await fetch(PREFS_API, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ table: 'sidebar', columns: { order, widths: {}, hidden: [] } }),
        });
        setSaveNote(res.ok ? 'Saved to your account' : 'Saved in this browser only');
      } catch {
        setSaveNote('Saved in this browser only');
      }
    },
    [storageKey, token]
  );

  const handleArrangeDrop = (result: DropResult) => {
    if (!result.destination || result.destination.droppableId !== result.source.droppableId) return;
    if (result.destination.index === result.source.index) return;
    const group = result.source.droppableId === 'top' ? null : result.source.droppableId.replace(/^group:/, '');
    persistOrder(moveSidebarEntry(navItems, group, result.source.index, result.destination.index));
  };
  const isActive = (href?: string) => {
    if (!href) return false;
    if (href === '/admin') {
      return pathname === '/admin';
    }
    return pathname?.startsWith(href) || false;
  };
  const groupHasActive = (item: NavItem) => (item.children ?? []).some((child) => isActive(child.href));

  // which groups are open: the one holding the page you are on opens by itself, any can be opened or closed by hand
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navItems.filter((item) => item.children && item.children.some((c) => c.href && pathname?.startsWith(c.href))).map((item) => [item.title, true]))
  );
  useEffect(() => {
    const holding = navItems.find((item) => item.children && item.children.some((c) => c.href && pathname?.startsWith(c.href)));
    if (holding) setOpenGroups((current) => (current[holding.title] ? current : { ...current, [holding.title]: true }));
  }, [pathname, navItems]);

  const handleNavigation = (href: string) => {
    router.push(href);
    if (isMobile) {
      onMobileClose();
    }
  };

  const handleGroupToggle = (title: string) => {
    setOpenGroups((current) => ({ ...current, [title]: !current[title] }));
  };

  const drawerContent = (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#fff',
      }}
    >
      {/* Logo Header */}
      <Box
        sx={{
          padding: 3,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #e0e0e0',
        }}
      >
        <Box
          sx={{
            position: 'relative',
            width: 160,
            height: 60,
            cursor: 'pointer',
          }}
          onClick={() => handleNavigation('/admin')}
        >
          <Image
            src="/images/logo.png"
            alt="Nikfoods Logo"
            fill
            style={{ objectFit: 'contain' }}
            priority
          />
        </Box>
        {isMobile && (
          <IconButton onClick={onMobileClose} size="small">
            <IconX size={20} />
          </IconButton>
        )}
      </Box>

      {arranging && (
        <Box sx={{ flex: 1, overflowY: 'auto', px: 2, py: 1.5 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 600, color: '#333', mb: 0.5 }}>Arrange your menu</Typography>
          <Typography sx={{ fontSize: 12, color: '#666', mb: 1.5 }}>Drag the dots. Pages move inside their group. Saved for you only.</Typography>
          <DragDropContext onDragEnd={handleArrangeDrop}>
            <Droppable droppableId="top">
              {(drop) => (
                <Box ref={drop.innerRef} {...drop.droppableProps}>
                  {navItems.map((item, index) => {
                    const Icon = item.icon;
                    const key = entryKey(item);
                    return (
                      <Draggable key={key} draggableId={key} index={index}>
                        {(drag, snap) => (
                          <Box ref={drag.innerRef} {...drag.draggableProps} sx={{ mb: 0.75 }}>
                            <Box
                              {...drag.dragHandleProps}
                              aria-label={`Drag ${item.title}`}
                              sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 1, borderRadius: 2, border: '1px solid #E5E7EB', bgcolor: snap.isDragging ? '#E6F0FF' : '#fff', cursor: 'grab', fontSize: 14, fontWeight: 600, color: '#333' }}
                            >
                              <IconGripVertical size={16} color="#9CA3AF" />
                              <Icon size={18} />
                              {item.title}
                            </Box>
                            {item.children && (
                              <Droppable droppableId={`group:${key}`} type={key}>
                                {(cdrop) => (
                                  <Box ref={cdrop.innerRef} {...cdrop.droppableProps} sx={{ pl: 3, pt: 0.5 }}>
                                    {item.children!.map((child, ci) => {
                                      const ChildIcon = child.icon;
                                      const ckey = entryKey(child);
                                      return (
                                        <Draggable key={ckey} draggableId={ckey} index={ci}>
                                          {(cd, cs) => (
                                            <Box
                                              ref={cd.innerRef}
                                              {...cd.draggableProps}
                                              {...cd.dragHandleProps}
                                              aria-label={`Drag ${child.title}`}
                                              sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.75, mb: 0.5, borderRadius: 1.5, bgcolor: cs.isDragging ? '#E6F0FF' : '#F9FAFB', cursor: 'grab', fontSize: 13, color: '#555' }}
                                            >
                                              <IconGripVertical size={14} color="#9CA3AF" />
                                              <ChildIcon size={16} />
                                              {child.title}
                                            </Box>
                                          )}
                                        </Draggable>
                                      );
                                    })}
                                    {cdrop.placeholder}
                                  </Box>
                                )}
                              </Droppable>
                            )}
                          </Box>
                        )}
                      </Draggable>
                    );
                  })}
                  {drop.placeholder}
                </Box>
              )}
            </Droppable>
          </DragDropContext>
        </Box>
      )}

      {/* Navigation */}
      <List sx={{ flex: 1, paddingY: 2, overflowY: 'auto', display: arranging ? 'none' : 'block' }}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.children ? groupHasActive(item) : isActive(item.href);

          if (item.children) {
            const open = Boolean(openGroups[item.title]);
            return (
              <Box key={item.title}>
                <ListItem disablePadding sx={{ paddingX: 2, marginBottom: 0.5 }}>
                  <ListItemButton
                    onClick={() => handleGroupToggle(item.title)}
                    aria-expanded={open}
                    sx={{
                      borderRadius: 2,
                      paddingY: 1.5,
                      backgroundColor: active ? '#E6F0FF' : 'transparent',
                      color: active ? '#4F8CFF' : '#333',
                      '&:hover': {
                        backgroundColor: active ? '#E6F0FF' : '#F5F5F5',
                      },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 40, color: 'inherit' }}>
                      <Icon size={20} />
                    </ListItemIcon>
                    <ListItemText
                      primary={item.title}
                      primaryTypographyProps={{
                        fontSize: '14px',
                        fontWeight: active ? 600 : 500,
                      }}
                    />
                    {open ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
                  </ListItemButton>
                </ListItem>
                <Collapse in={open} timeout="auto" unmountOnExit>
                  <List component="div" disablePadding>
                    {item.children.map((child) => {
                      const ChildIcon = child.icon;
                      const childActive = isActive(child.href);
                      return (
                        <ListItem
                          key={child.title}
                          disablePadding
                          sx={{ paddingX: 2, marginBottom: 0.5 }}
                        >
                          <ListItemButton
                            onClick={() => child.href && handleNavigation(child.href)}
                            sx={{
                              borderRadius: 2,
                              paddingY: 1.5,
                              paddingLeft: 6,
                              backgroundColor: childActive ? '#E6F0FF' : 'transparent',
                              color: childActive ? '#4F8CFF' : '#666',
                              '&:hover': {
                                backgroundColor: childActive ? '#E6F0FF' : '#F5F5F5',
                              },
                            }}
                          >
                            <ListItemIcon sx={{ minWidth: 40, color: 'inherit' }}>
                              <ChildIcon size={18} />
                            </ListItemIcon>
                            <ListItemText
                              primary={child.title}
                              primaryTypographyProps={{
                                fontSize: '13px',
                                fontWeight: childActive ? 600 : 500,
                              }}
                            />
                          </ListItemButton>
                        </ListItem>
                      );
                    })}
                  </List>
                </Collapse>
              </Box>
            );
          }

          return (
            <ListItem key={item.title} disablePadding sx={{ paddingX: 2, marginBottom: 0.5 }}>
              <ListItemButton
                onClick={() => item.href && handleNavigation(item.href)}
                sx={{
                  borderRadius: 2,
                  paddingY: 1.5,
                  backgroundColor: active ? '#E6F0FF' : 'transparent',
                  color: active ? '#4F8CFF' : '#333',
                  '&:hover': {
                    backgroundColor: active ? '#E6F0FF' : '#F5F5F5',
                  },
                }}
              >
                <ListItemIcon sx={{ minWidth: 40, color: 'inherit' }}>
                  <Icon size={20} />
                </ListItemIcon>
                <ListItemText
                  primary={item.title}
                  primaryTypographyProps={{
                    fontSize: '14px',
                    fontWeight: active ? 600 : 500,
                  }}
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>

      {/* Footer */}
      <Divider />
      {!isPacker && (
        <Box sx={{ px: 2, pt: 1.5, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {arranging ? (
            <>
              <Button size="small" variant="contained" onClick={() => { setArranging(false); setSaveNote(''); }} sx={{ textTransform: 'none' }}>
                Done
              </Button>
              <Button size="small" onClick={() => persistOrder(adminNavItems)} disabled={savedOrder.length === 0} sx={{ textTransform: 'none' }}>
                Reset to default
              </Button>
              {saveNote && <Typography sx={{ fontSize: 11, color: '#6B7280', width: '100%' }}>{saveNote}</Typography>}
            </>
          ) : (
            <Button size="small" startIcon={<IconArrowsSort size={16} />} onClick={() => setArranging(true)} sx={{ textTransform: 'none', color: '#666' }}>
              Arrange menu
            </Button>
          )}
        </Box>
      )}
      <Box sx={{ padding: 2 }}>
        <Box
          sx={{
            padding: 2,
            backgroundColor: '#FFF9F2',
            borderRadius: 2,
            border: '1px solid #FFE8CC',
          }}
        >
          <Box sx={{ fontSize: '12px', color: '#666', textAlign: 'center' }}>
            Nikfoods Admin
          </Box>
          <Box sx={{ fontSize: '11px', color: '#999', textAlign: 'center', marginTop: 0.5 }}>
            v1.0.0
          </Box>
        </Box>
      </Box>
    </Box>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      {!isMobile && (
        <Drawer
          variant="permanent"
          sx={{
            width: 270,
            flexShrink: 0,
            '& .MuiDrawer-paper': {
              width: 270,
              boxSizing: 'border-box',
              borderRight: '1px solid #e0e0e0',
            },
          }}
        >
          {drawerContent}
        </Drawer>
      )}

      {/* Mobile Sidebar */}
      {isMobile && (
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={onMobileClose}
          ModalProps={{
            keepMounted: true,
          }}
          sx={{
            '& .MuiDrawer-paper': {
              width: 270,
              boxSizing: 'border-box',
            },
          }}
        >
          {drawerContent}
        </Drawer>
      )}
    </>
  );
}
