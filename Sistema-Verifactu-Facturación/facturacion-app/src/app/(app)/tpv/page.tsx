'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Lock, Unlock, List, X, Store, Settings as SettingsIcon, Keyboard, PlusCircle, Receipt, ScanBarcode, TrendingUp, Armchair, CircleHelp, UsersRound, ChefHat, Split } from 'lucide-react';
import TpvCaja from '@/components/tpv/TpvCaja';
import { resumenDeCaja, type MovimientoCaja, type ResumenCaja } from '@/lib/tpv/caja';
import TpvProductGrid from '@/components/tpv/TpvProductGrid';
import TpvCart from '@/components/tpv/TpvCart';
import TpvCheckout, { type CobroConfirmado } from '@/components/tpv/TpvCheckout';
import { direccionDeCliente } from '@/components/tpv/TpvClienteVenta';
import TpvCashSession, { type DatosTurno } from '@/components/tpv/TpvCashSession';
import TpvTicket from '@/components/tpv/TpvTicket';
import TpvCustomItemModal from '@/components/tpv/TpvCustomItemModal';
import TpvKeyboardHelpModal from '@/components/tpv/TpvKeyboardHelpModal';
import TpvAyudaModal from '@/components/tpv/TpvAyudaModal';
import TpvQuickCreateProductModal from '@/components/tpv/TpvQuickCreateProductModal';
import TpvTodaySalesModal from '@/components/tpv/TpvTodaySalesModal';
import TpvInsightsModal from '@/components/tpv/TpvInsightsModal';
import TpvWeightModal from '@/components/tpv/TpvWeightModal';
import TpvDialogo from '@/components/tpv/TpvDialogo';
import TpvTables from '@/components/tpv/TpvTables';
import TpvLineEditor from '@/components/tpv/TpvLineEditor';
import TpvComanda from '@/components/tpv/TpvComanda';
import TpvDividirCuenta from '@/components/tpv/TpvDividirCuenta';
import {
  getProducts, getCompanySettings, saveCompanySettings, getCompanyCategories,
  getActivePosSession, openPosSession, closePosSession, ensureWalkInClient,
  issueInvoice, saveProduct, getOnboardingStatus, getInvoices, getOfertas, getLotes, getMovimientosCaja,
} from '@/lib/storage';
import {
  getOpenChecks, createOpenCheck, saveOpenCheck, deleteOpenCheck, OpenCheck,
} from '@/lib/openChecks';
import { generateId, getToday, calculateInvoiceTotals, formatCurrency } from '@/lib/utils';
import type { PlanId } from '@/lib/plans';
import { isTpvEnabled, defaultTpvModeForSector } from '@/lib/constants';
import { numeroDelTicket, numeroSinConexion } from '@/lib/tpvOffline';
import { anulacionDeCocina, cobradoPorMetodo, datosDePagos, marcarEnviado, metodoPrincipal, pendienteDeCocina, resumenDelCobro } from '@/lib/tpv/cobro';
import { lotesFrenadosEnLineas } from '@/lib/lotes';
import { getDeviceSuffix } from '@/lib/offlineDb';
import { posAudio } from '@/lib/posAudio';
import {
  Product, CompanySettings, PosSession, PosCartLine, PosHeldSale, Oferta, Lote,
  Invoice, InvoiceStatus, PaymentMethod, UnitOfMeasure
} from '@/lib/types';
import { useToast } from '@/hooks/useToast';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import ToastContainer from '@/components/ui/ToastContainer';
import { evaluatePlanLimit } from '@/lib/planLimits';
import SubscriptionPaywallModal from '@/components/ui/SubscriptionPaywallModal';
import ChipPerfil from '@/components/perfiles/ChipPerfil';
import { usePerfiles } from '@/lib/perfilesCliente';

const HELD_SALES_KEY = 'tpv-held-sales';

function loadHeldSales(): PosHeldSale[] {
  try {
    const raw = localStorage.getItem(HELD_SALES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistHeldSales(sales: PosHeldSale[]) {
  localStorage.setItem(HELD_SALES_KEY, JSON.stringify(sales));
}

export default function TpvPage() {
  const { activo: perfilTpv, enUso: perfilesEnUso, cargado: perfilesCargados } = usePerfiles();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<{ value: string; label: string }[]>([]);
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [session, setSession] = useState<PosSession | undefined>(undefined);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [sessionDismissed, setSessionDismissed] = useState(false);
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [heldSales, setHeldSales] = useState<PosHeldSale[]>([]);
  const [heldListOpen, setHeldListOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customItemOpen, setCustomItemOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateBarcode, setQuickCreateBarcode] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [todaySalesOpen, setTodaySalesOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [ayudaOpen, setAyudaOpen] = useState(false);
  const [ofertas, setOfertas] = useState<Oferta[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [weightProduct, setWeightProduct] = useState<Product | null>(null);
  const [cashModalMode, setCashModalMode] = useState<'open' | 'close' | null>(null);
  // La caja del turno (F8): informe X, entradas y retiradas, y desde ahí el cierre.
  const [cajaOpen, setCajaOpen] = useState(false);
  const [lastSale, setLastSale] = useState<{ invoice: Invoice; cashGiven?: number; cambio?: number; recienCobrada?: boolean } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // --- Mesas (modo restaurante) ---
  const [tpvView, setTpvView] = useState<'products' | 'tables'>('products');
  const [checks, setChecks] = useState<OpenCheck[]>([]);
  // Mesa activa cuya cuenta se está editando (panel lateral derecho)
  const [activeCheck, setActiveCheck] = useState<OpenCheck | null>(null);
  // Cuenta que se está cobrando (abre TpvCheckout con sus líneas)
  const [checkoutCheck, setCheckoutCheck] = useState<OpenCheck | null>(null);
  // Cobro de una parte de la mesa: lo que se cobra y lo que se queda.
  const [parteMesa, setParteMesa] = useState<{ cobrar: PosCartLine[]; quedan: PosCartLine[] } | null>(null);
  const [dividirOpen, setDividirOpen] = useState(false);
  const [comandaOpen, setComandaOpen] = useState(false);
  // Línea que se está cambiando (cantidad, precio, descuento, nota).
  const [lineaEditada, setLineaEditada] = useState<string | null>(null);
  const { toasts, removeToast, success, error: toastError } = useToast();
  const [paywallState, setPaywallState] = useState<{ title: string; description: string; requiredPlan: PlanId } | null>(null);

  // Modo kiosk del instalador TPV (electron expone window.klimaDesktop.mode).
  // En él el cajero no puede salir del terminal: se oculta "Salir del TPV"
  // y el enlace a Ajustes. Se lee tras el montaje para no diferir del SSR.
  const [isTpvKiosk, setIsTpvKiosk] = useState(false);
  useEffect(() => {
    const desktop = (window as { klimaDesktop?: { mode?: string } }).klimaDesktop;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsTpvKiosk(desktop?.mode === 'tpv');
  }, []);

  // El TPV no se abandona con el historial del navegador: ni el botón
  // "atrás", ni Alt+←, ni el gesto de retroceso en pantallas táctiles.
  // Por defecto, en cualquier dispositivo. Al entrar se añade un ancla al
  // historial y cada intento de volver empuja de nuevo el TPV al frente.
  // La salida solo es deliberada: el botón "Salir del TPV" (modo web) o
  // cerrar la ventana (kiosk de escritorio).
  useEffect(() => {
    window.history.pushState(null, '', window.location.href);
    const onPopState = () => {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadProducts = useCallback(async () => {
    // Las ofertas y los lotes viajan con el catálogo: el TPV los necesita en
    // cada venta y ninguno de los dos puede depender de que haya línea —una
    // promoción que deja de aplicarse sin internet es un cliente al que se le
    // cobra de más, y un lote parado que se vende sin internet es peor—.
    const [prods, cats, ofs, lts] = await Promise.all([
      getProducts(), getCompanyCategories(), getOfertas(), getLotes(),
    ]);
    setProducts(prods);
    setCategories(cats);
    setOfertas(ofs);
    setLotes(lts);
  }, []);

  const loadChecks = useCallback(async () => {
    setChecks(await getOpenChecks());
  }, []);

  useEffect(() => {
    (async () => {
      const [stg, active] = await Promise.all([getCompanySettings(), getActivePosSession()]);
      setSettings(stg);
      setSession(active);
      setSessionChecked(true);
      setHeldSales(loadHeldSales());
      await Promise.all([loadProducts(), loadChecks()]);
    })();
  }, [loadProducts, loadChecks]);

  // Atajos de teclado globales para el cajero
  const isAnyModalOpen = useMemo(
    () => checkoutOpen || customItemOpen || quickCreateOpen || shortcutsOpen ||
      heldListOpen || cashModalMode !== null || lastSale !== null || todaySalesOpen || insightsOpen || weightProduct !== null || ayudaOpen ||
      lineaEditada !== null || dividirOpen || comandaOpen || cajaOpen,
    [checkoutOpen, customItemOpen, quickCreateOpen, shortcutsOpen, heldListOpen, cashModalMode, lastSale, todaySalesOpen, insightsOpen, weightProduct, ayudaOpen, lineaEditada, dividirOpen, comandaOpen, cajaOpen],
  );

  const holdSale = useCallback(() => {
    if (cart.length === 0) return;
    const held: PosHeldSale = {
      id: generateId(),
      label: `Venta aparcada · ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`,
      heldAt: new Date().toISOString(),
      lines: cart,
    };
    const next = [...heldSales, held];
    setHeldSales(next);
    persistHeldSales(next);
    setCart([]);
    posAudio.playHold();
    success('Venta aparcada', 'Puedes retomarla desde "Aparcadas".');
  }, [cart, heldSales, success]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === 'F2' || e.key === ' ') {
        // La barra espaciadora escribe en el buscador; F2 cobra siempre. Antes
        // F2 tampoco funcionaba con el cursor en el buscador, que es donde el
        // TPV lo deja después de cada venta.
        if (isAnyModalOpen || (e.key === ' ' && document.activeElement?.tagName === 'INPUT')) return;
        // Con una mesa abierta, F2 cobra la mesa.
        if (activeCheck && activeCheck.lines.length > 0) {
          e.preventDefault();
          setCheckoutCheck(activeCheck);
          setParteMesa(null);
          setCheckoutOpen(true);
        } else if (!activeCheck && cart.length > 0) {
          e.preventDefault();
          setCheckoutOpen(true);
        }
        return;
      }
      if (e.key === 'F3') {
        if (!isAnyModalOpen && !activeCheck && cart.length > 0) {
          e.preventDefault();
          holdSale();
        }
        return;
      }
      if (e.key === 'F4') {
        if (!isAnyModalOpen) {
          e.preventDefault();
          setCustomItemOpen(true);
        }
        return;
      }
      if (e.key === 'F5') {
        if (!isAnyModalOpen) {
          e.preventDefault();
          setQuickCreateBarcode('');
          setQuickCreateOpen(true);
        }
        return;
      }
      if (e.key === 'F7') {
        if (!isAnyModalOpen) {
          e.preventDefault();
          setTodaySalesOpen(true);
        }
        return;
      }
      if (e.key === 'F8') {
        if (!isAnyModalOpen) {
          e.preventDefault();
          if (session) setCajaOpen(true);
          else setSessionDismissed(false);
        }
        return;
      }
      if (e.key === 'F12' || (e.key === '?' && document.activeElement?.tagName !== 'INPUT')) {
        e.preventDefault();
        setShortcutsOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, isAnyModalOpen, holdSale, activeCheck, session]);

  /**
   * LAS OFERTAS Y LOS DESCUENTOS, SOBRE EL CARRITO Y EN VIVO
   *
   * Se recalculan en cada cambio del carrito con la MISMA función que hace
   * las líneas de la factura (`resumenDelCobro`): el 3x2 tiene que dar lo
   * mismo en la caja que en el papel, y la única manera de garantizarlo es
   * que sea el mismo código y no dos que se parecen.
   *
   * El descuento de la oferta NO pisa el que el cajero haya puesto a mano:
   * viaja aparte, en el segundo hueco de descuento de la línea, y el de
   * todo el ticket en el tercero.
   */
  const [descuentoTicket, setDescuentoTicket] = useState(0);
  const categoriaDe = useCallback((id: string) => products.find(p => p.id === id)?.category, [products]);
  const resumenDe = useCallback(
    (lineas: PosCartLine[], descuento = 0) => resumenDelCobro(lineas, { ofertas, categoriaDe, descuentoTicket: descuento }),
    [ofertas, categoriaDe],
  );
  const resumen = useMemo(() => resumenDe(cart, descuentoTicket), [resumenDe, cart, descuentoTicket]);

  /**
   * Las ofertas para PINTARLAS: los euros y la frase del cartel.
   *
   * Cuando dos ofertas caen sobre la misma línea se enseña la que más
   * descuenta y se suman los euros de todas. Poner tres frases debajo de un
   * artículo en un carrito es ilegible, y la que más descuenta es la que el
   * cliente ha visto en el cartel.
   */
  const ofertasDe = useCallback((r: typeof resumen) => {
    const mapa = new Map<number, { ahorro: number; detalle: string }>();
    r.ofertas.lineas.forEach((linea, i) => {
      if (linea.ahorro <= 0) return;
      const suyas = r.ofertas.aplicadas.filter(a => a.lineaId === linea.id);
      const mayor = suyas.slice().sort((a, b) => b.ahorro - a.ahorro)[0];
      mapa.set(i, {
        ahorro: linea.ahorro,
        detalle: suyas.length > 1 ? `${mayor?.detalle ?? ''} +${suyas.length - 1}` : (mayor?.detalle ?? ''),
      });
    });
    return mapa;
  }, []);
  const ofertasParaElCarrito = useMemo(() => ofertasDe(resumen), [ofertasDe, resumen]);
  const total = resumen.total;

  // --- Carrito ---

  const addProductToCart = (product: Product, quantity: number = 1) => {
    setCart(prev => {
      const existing = prev.find(l => l.productId === product.id);
      if (existing) {
        const nextQty = product.unit === UnitOfMeasure.KG
          ? Math.round((existing.quantity + quantity) * 1000) / 1000
          : existing.quantity + quantity;
        return prev.map(l => l.productId === product.id ? { ...l, quantity: nextQty } : l);
      }
      const line: PosCartLine = {
        productId: product.id,
        productName: product.name,
        productRef: product.ref,
        unitPrice: product.unitPrice,
        unit: product.unit,
        taxRate: product.defaultTaxRate,
        quantity: product.unit === UnitOfMeasure.KG ? Math.round(quantity * 1000) / 1000 : quantity,
        discountPercent: 0,
        stockQuantity: product.stockQuantity ?? 0,
      };
      return [...prev, line];
    });
    posAudio.playScan();
    if (product.lowStockThreshold != null && (product.stockQuantity ?? 0) <= 0) {
      posAudio.playError();
      toastError('Sin stock', `${product.name} está marcado sin stock — revisa antes de vender.`);
    }
  };

  const handleAddCustomItem = (item: { name: string; unitPrice: number; quantity: number; taxRate: number }) => {
    const customId = `custom-${generateId()}`;
    const line: PosCartLine = {
      productId: customId,
      productName: item.name,
      productRef: 'VAR',
      unitPrice: item.unitPrice,
      unit: UnitOfMeasure.UNIDAD,
      taxRate: item.taxRate,
      quantity: item.quantity,
      discountPercent: 0,
      stockQuantity: 999,
    };
    setCart(prev => [...prev, line]);
    posAudio.playScan();
    success('Artículo añadido', `${item.name} por ${item.unitPrice.toFixed(2)} €`);
  };

  const handleProductCreated = async (newProduct: Product) => {
    await loadProducts();
    addProductToCart(newProduct);
    success('Producto registrado', `${newProduct.name} añadido al catálogo y al ticket.`);
  };

  // Añade un producto a la cuenta activa (modo mesa)
  const addToCheck = async (product: Product, quantity = 1) => {
    if (!activeCheck) return;
    const qty = product.unit === UnitOfMeasure.KG
      ? Math.round(quantity * 1000) / 1000
      : quantity;
    const base: PosCartLine = {
      productId: product.id,
      productName: product.name,
      productRef: product.ref,
      unitPrice: product.unitPrice,
      unit: product.unit,
      taxRate: product.defaultTaxRate,
      quantity: qty,
      discountPercent: 0,
      stockQuantity: product.stockQuantity ?? 0,
    };
    await updateCheck(c => {
      const existe = c.lines.some(l => l.productId === base.productId);
      return {
        ...c,
        lines: existe
          ? c.lines.map(l => l.productId === base.productId ? { ...l, quantity: Math.round((l.quantity + base.quantity) * 1000) / 1000 } : l)
          : [...c.lines, base],
      };
    });
    posAudio.playScan();
  };

  // Selector unificado: va a la cuenta activa si hay una, si no al carrito
  // «3*» en el buscador: el siguiente producto (tocado o escaneado) entra por 3.
  const [multiplicador, setMultiplicador] = useState<number | null>(null);

  const handleSelectProduct = (product: Product) => {
    // Lo que se vende a peso pide el peso; el multiplicador es para unidades.
    const cantidad = product.unit === UnitOfMeasure.KG ? 1 : (multiplicador ?? 1);
    if (multiplicador) setMultiplicador(null);
    if (activeCheck) { addToCheck(product, cantidad).then(); return; }
    addProductToCart(product, cantidad);
  };

  const handleAddWeight = (kg: number) => {
    if (!weightProduct) return;
    if (activeCheck) {
      addToCheck(weightProduct, kg).then();
    } else {
      addProductToCart(weightProduct, kg);
    }
    setWeightProduct(null);
  };

  const handleScan = (code: string): boolean => {
    // Código de báscula (PLU): empieza por 2 + 5 dígitos de producto, con
    // peso y dígito de control opcionales (EAN de 6-13 dígitos).
    const pluMatch = /^2\d{5}/.exec(code);
    if (pluMatch && code.length >= 6 && code.length <= 13) {
      const base = code.slice(0, 6);
      const weighted = products.find(p => p.barcode === code || p.barcode === base || p.ref === base);
      if (weighted && weighted.unit === UnitOfMeasure.KG) {
        setWeightProduct(weighted);
        return true;
      }
    }

    const match = products.find(p => p.barcode === code || p.ref.toLowerCase() === code.toLowerCase());
    if (!match) {
      posAudio.playError();
      toastError('Código no registrado', `Abriendo ficha para dar de alta "${code}"...`);
      setQuickCreateBarcode(code);
      setQuickCreateOpen(true);
      return false;
    }
    handleSelectProduct(match);
    return true;
  };

  // Escáner de mostrador (teclado-clavija): funciona sin necesidad de foco
  const { scanning } = useBarcodeScanner({ onScan: handleScan, disabled: isAnyModalOpen });

  // Tras cerrar cualquier ventana, devuelve el foco al buscador para que
  // el siguiente escaneo llegue directo.
  const prevModalOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = prevModalOpenRef.current;
    prevModalOpenRef.current = isAnyModalOpen;
    if (wasOpen && !isAnyModalOpen) {
      searchInputRef.current?.focus();
    }
  }, [isAnyModalOpen]);

  const incrementLine = (productId: string) =>
    setCart(prev => prev.map(l => l.productId === productId ? { ...l, quantity: l.quantity + 1 } : l));
  const decrementLine = (productId: string) =>
    setCart(prev => prev
      .map(l => l.productId === productId ? { ...l, quantity: l.quantity - 1 } : l)
      .filter(l => l.quantity > 0));
  const removeLine = (productId: string) => setCart(prev => prev.filter(l => l.productId !== productId));
  const updateLine = (productId: string, cambios: Partial<PosCartLine>) =>
    setCart(prev => prev.map(l => l.productId === productId ? { ...l, ...cambios } : l));
  const clearCart = () => { setCart([]); setDescuentoTicket(0); };

  // --- Operaciones sobre líneas de cuenta de mesa ---
  // La cuenta abierta, al día también entre dos toques seguidos: con el
  // estado de React, el segundo «+» partía de la cuenta de antes del primero.
  const activeCheckRef = useRef<OpenCheck | null>(null);
  useEffect(() => { activeCheckRef.current = activeCheck; }, [activeCheck]);
  const updateCheck = async (fn: (c: OpenCheck) => OpenCheck) => {
    const actual = activeCheckRef.current;
    if (!actual) return;
    const updated = fn(actual);
    activeCheckRef.current = updated;
    setActiveCheck(updated);
    setChecks(prev => prev.map(c => c.id === updated.id ? updated : c));
    await saveOpenCheck(updated);
  };
  /**
   * Cambia las unidades de una línea de la mesa. Si baja de lo que ya está
   * en cocina, lo que sobra se apunta para anularlo en la próxima comanda:
   * la cocina tiene que enterarse de que esa ración ya no sale.
   */
  const conUnidades = (c: OpenCheck, productId: string, nuevas: (l: PosCartLine) => number, cambios: Partial<PosCartLine> = {}): OpenCheck => {
    const anuladas = [...(c.anuladas ?? [])];
    const lines = c.lines.flatMap(l => {
      if (l.productId !== productId) return [l];
      const q = Math.round(Math.max(0, nuevas(l)) * 1000) / 1000;
      const anulada = anulacionDeCocina(l, q);
      if (anulada) anuladas.push(anulada);
      return q > 0 ? [{ ...l, ...cambios, quantity: q, enviadoCocina: Math.min(q, l.enviadoCocina ?? 0) }] : [];
    });
    return { ...c, lines, anuladas };
  };
  const cambiarUnidadesMesa = (productId: string, nuevas: (l: PosCartLine) => number) =>
    updateCheck(c => conUnidades(c, productId, nuevas));
  const incCheckLine = (productId: string) => cambiarUnidadesMesa(productId, l => l.quantity + 1);
  const decCheckLine = (productId: string) => cambiarUnidadesMesa(productId, l => l.quantity - 1);
  const removeCheckLine = (productId: string) => cambiarUnidadesMesa(productId, () => 0);
  const clearCheckLines = () => updateCheck(c => ({
    ...c,
    lines: [],
    anuladas: [...(c.anuladas ?? []), ...c.lines.map(l => anulacionDeCocina(l, 0)).filter(a => a !== null)],
  }));
  const updateCheckLine = (productId: string, cambios: Partial<PosCartLine>) =>
    updateCheck(c => conUnidades(c, productId, l => cambios.quantity ?? l.quantity, cambios));

  /** La comanda se ha mandado: lo que hay en la mesa ya está en cocina. */
  const comandaEnviada = async (impresa: boolean) => {
    await updateCheck(c => ({ ...c, lines: marcarEnviado(c.lines), anuladas: [] }));
    setComandaOpen(false);
    success(impresa ? 'Comanda impresa' : 'Comanda marcada', 'La siguiente comanda llevará solo lo nuevo.');
  };

  // --- Handlers de mesas ---
  // Abrir una mesa la pone en el panel de la derecha y enseña los
  // productos: lo que se toque a partir de ahí va a su cuenta.
  const handleOpenTable = async (tableId: string) => {
    const check = await createOpenCheck(tableId);
    await loadChecks();
    setActiveCheck(check);
    setTpvView('products');
  };

  const handleSelectCheck = (check: OpenCheck) => {
    setActiveCheck(check);
    setTpvView('products');
  };

  /** Deja la mesa (sigue abierta) y vuelve al plano. Una mesa vacía se libera. */
  const salirDeMesa = async () => {
    const c = activeCheckRef.current;
    setActiveCheck(null);
    setTpvView('tables');
    if (c && c.lines.length === 0) await deleteOpenCheck(c.id);
    await loadChecks();
  };

  // --- Aparcar venta ---

  const resumeHeld = (id: string) => {
    const held = heldSales.find(h => h.id === id);
    if (!held) return;
    setCart(held.lines);
    const next = heldSales.filter(h => h.id !== id);
    setHeldSales(next);
    persistHeldSales(next);
    setHeldListOpen(false);
  };

  const discardHeld = (id: string) => {
    const next = heldSales.filter(h => h.id !== id);
    setHeldSales(next);
    persistHeldSales(next);
  };

  // --- Caja ---

  const handleOpenSession = async (startingCash: number) => {
    const opened = await openPosSession(startingCash);
    setSession(opened);
  };

  const handleCloseSession = async (countedCash: number): Promise<PosSession> => {
    if (!session) throw new Error('No hay turno abierto.');
    const closed = await closePosSession(session.id, countedCash);
    return closed;
  };

  /**
   * Lo vendido desde que se abrió la caja, repartido por forma de pago.
   *
   * Se calcula aquí y no en el servidor porque los datos ya están en el
   * navegador: son las mismas facturas que alimentan «Tickets Hoy». Si algo
   * falla, se devuelve `undefined` y el cierre se queda sin resumen, que es
   * mejor que un cierre que no se puede completar.
   */
  // Lo del turno: lo cobrado con esta caja abierta (también sin conexión,
  // en la serie propia de la caja) y sin lo anulado. Un ticket pagado con
  // dos cosas cuenta en las dos, cada una por su parte.
  const facturasDelTurno = useCallback(async (): Promise<Invoice[]> => {
    if (!session || !settings) return [];
    const desde = new Date(session.openedAt).getTime();
    return (await getInvoices()).filter(i => i.status !== InvoiceStatus.ANULADA && (
      i.posSessionId === session.id
      || (!i.posSessionId && i.series === settings.tpvSeries && new Date(i.createdAt).getTime() >= desde)));
  }, [session, settings]);

  const datosDelTurno = async (): Promise<DatosTurno | undefined> => {
    if (!session || !settings) return undefined;
    try {
      const delTurno = await facturasDelTurno();
      const cobrado = cobradoPorMetodo(delTurno);
      const porMetodo = (m: PaymentMethod) => cobrado.get(m) ?? 0;

      const unidades = new Map<string, number>();
      for (const factura of delTurno) {
        for (const linea of factura.lineItems ?? []) {
          unidades.set(linea.productName, (unidades.get(linea.productName) ?? 0) + (linea.quantity ?? 0));
        }
      }

      return {
        ventasEfectivo: porMetodo(PaymentMethod.EFECTIVO),
        ventasTarjeta: porMetodo(PaymentMethod.TARJETA),
        ventasBizum: porMetodo(PaymentMethod.BIZUM),
        numeroVentas: delTurno.filter(i => i.tipo !== 'rectificativa').length,
        masVendidos: [...unidades.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([nombre, uds]) => ({ nombre, unidades: uds })),
      };
    } catch {
      return undefined;
    }
  };

  // Se calculan al abrir el modal de cierre, no al cerrarlo: leer las
  // facturas tarda, y para cuando la caja está contada ya están listas.
  const [turno, setTurno] = useState<DatosTurno | undefined>(undefined);
  useEffect(() => {
    if (cashModalMode !== 'close') return;
    let vivo = true;
    void datosDelTurno().then(d => { if (vivo) setTurno(d); });
    return () => { vivo = false; };
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [cashModalMode]);

  // Se deriva en vez de limpiarse dentro del efecto: escribir estado en el
  // cuerpo de un efecto encadena renders, y aquí basta con no pasar lo del
  // turno anterior cuando el modal no está abierto.
  const turnoActual = cashModalMode === 'close' ? turno : undefined;

  // El informe Z (para imprimirlo al cerrar): lo mismo que el X, con lo contado.
  const [informeZ, setInformeZ] = useState<{ resumen: ResumenCaja; movimientos: MovimientoCaja[] } | undefined>(undefined);
  useEffect(() => {
    if (cashModalMode !== 'close' || !session) return;
    let vivo = true;
    void Promise.all([facturasDelTurno(), getMovimientosCaja(session.id).catch(() => [] as MovimientoCaja[])])
      .then(([f, m]) => { if (vivo) setInformeZ({ resumen: resumenDeCaja(session.startingCash, f, m), movimientos: m }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [cashModalMode, session, facturasDelTurno]);

  const finishClosingSession = () => {
    setSession(undefined);
    setSessionDismissed(false);
    setCashModalMode(null);
  };

  // --- Cobro ---

  /**
   * Emite una factura de TPV.
   * @param linesOverride - Si se pasa, se cobran esas líneas en lugar del carrito
   *                        (uso: cobro de cuenta de mesa). El carrito no se limpia.
   * @param descuentoOverride - El descuento al ticket de esas líneas.
   */
  const handleConfirmCheckout = async (cobro: CobroConfirmado, linesOverride?: PosCartLine[], descuentoOverride?: number) => {
    if (!settings) throw new Error('No se han cargado los datos de la empresa.');

    const existingInvoices = await getInvoices();
    const planCheck = evaluatePlanLimit(settings, existingInvoices);
    if (!planCheck.allowed) {
      setCheckoutOpen(false);
      setPaywallState({
        title: 'Has llegado al límite de tu plan',
        description: planCheck.reason || 'Suscripción inactiva o límite de facturación alcanzado.',
        requiredPlan: planCheck.requiredPlan || 'pro',
      });
      throw new Error(planCheck.reason);
    }

    const onboarding = await getOnboardingStatus();
    if (!onboarding.isComplete) {
      throw new Error(onboarding.message);
    }

    // Con los datos del cliente, factura completa (F1) a su nombre; sin
    // ellos, el ticket de siempre a «Venta al público».
    const client = cobro.cliente ?? await ensureWalkInClient();
    const now = new Date().toISOString();

    // Usar las líneas proporcionadas (mesa) o el carrito actual (venta normal)
    const lines = linesOverride ?? cart;
    const { lineas: lineItems } = resumenDe(lines, linesOverride ? (descuentoOverride ?? 0) : descuentoTicket);

    /**
     * EL PORTERO DEL LOTE
     *
     * Antes de emitir nada: si alguna línea sale de un lote inmovilizado o
     * retirado, la venta no pasa. La base de datos también lo impide —hay un
     * disparador en `invoice_line_items`—, pero eso da un error de servidor
     * a mitad del cobro; aquí se para antes y se explica cuál es el lote y
     * por qué está parado, que es lo que el cajero necesita saber para
     * apartar el género.
     */
    const frenados = lotesFrenadosEnLineas(lineItems, lotes);
    if (frenados.length > 0) {
      const detalle = frenados
        .map(f => `${f.codigo} (${f.productName}): ${f.motivo || 'sin motivo anotado'}`)
        .join(' · ');
      throw new Error(`No se puede vender: el lote ${detalle}. Aparta el género y quítalo del ticket.`);
    }

    const totals = calculateInvoiceTotals(lineItems);

    // El número del ticket. Con conexión, el correlativo de la serie del
    // TPV. Sin conexión, el de la serie propia de esta caja
    // («TPVK3F9-2026-0001», ver `serieDelDispositivo`): es definitivo, así
    // que el número impreso y el del QR son los que acaban registrados.
    const offline = !navigator.onLine;
    const ano = new Date().getFullYear();
    const todas = await getInvoices();
    let series = settings.tpvSeries;
    let number: string;
    if (offline) {
      const propia = numeroSinConexion(todas.map(i => i.number), settings.tpvSeries, await getDeviceSuffix(), ano);
      series = propia.serie;
      number = propia.numero;
    } else {
      number = numeroDelTicket(
        todas.filter(i => i.series === settings.tpvSeries).map(i => i.number),
        settings.tpvSeries, settings.nextTpvNumber, ano,
      );
    }
    const nextTpvNum = parseInt(number.split('-')[2], 10);

    const invoice: Invoice = {
      id: generateId(),
      number,
      series,
      clientId: client.id,
      clientName: client.businessName,
      clientNif: client.nif,
      clientAddress: cobro.cliente ? direccionDeCliente(cobro.cliente) : '',
      ...(cobro.cliente ? { tipoFacturaFiscal: 'F1' as const } : {}),
      issueDate: getToday(),
      dueDate: getToday(),
      status: InvoiceStatus.BORRADOR,
      lineItems,
      ...totals,
      paymentMethod: metodoPrincipal(cobro.pagos),
      datosExtras: datosDePagos(cobro.pagos),
      notes: linesOverride ? `Cuenta mesa ${checkoutCheck?.tableId ?? ''}` : 'Venta de TPV',
      createdAt: now,
      updatedAt: now,
      posSessionId: session?.id,
      numberTemporary: offline,
    };

    const issued = await issueInvoice(invoice);

    // El contador de la serie principal sólo avanza con ventas de esa
    // serie: una venta sin conexión va en la serie de la caja y no debe
    // moverlo.
    if (!offline) {
      const updatedSettings = { ...settings, nextTpvNumber: nextTpvNum + 1 };
      setSettings(updatedSettings);
      try {
        await saveCompanySettings(updatedSettings);
      } catch {
        console.warn('Could not update nextTpvNumber in backend, but invoice was emitted.');
      }
    }

    for (const line of lines) {
      if (!line.productId.startsWith('custom-')) {
        try {
          // El stock lo descuenta la base de datos al emitirse el ticket
          // (migración 074). Aquí solo el contador de unidades vendidas
          // (base del orden inteligente del grid), sin pisar ese stock.
          const prod = products.find(p => p.id === line.productId);
          if (prod) {
            await saveProduct({ ...prod, unitsSold: (prod.unitsSold ?? 0) + line.quantity }, { conservarStock: true });
          }
        } catch {
          toastError('Aviso de stock', `No se pudo actualizar el stock de ${line.productName}.`);
        }
      }
    }

    setLastSale({ invoice: issued, cashGiven: cobro.entregado, cambio: cobro.cambio, recienCobrada: true });
    setCheckoutOpen(false);

    if (!linesOverride) {
      // Venta de carrito normal: limpiar el carrito
      setCart([]);
      setDescuentoTicket(0);
    }
    // Si es cobro de mesa, el borrado del check lo hace handleChargeCheck

    loadProducts();
  };

  /**
   * Cobra la cuenta de una mesa, entera o una parte. Entera, la mesa queda
   * libre; una parte, se queda con lo que falta por cobrar.
   */
  const handleChargeCheck = async (cobro: CobroConfirmado) => {
    if (!checkoutCheck) return;
    const lineas = parteMesa?.cobrar ?? checkoutCheck.lines;
    await handleConfirmCheckout(cobro, lineas, checkoutCheck.descuentoTicket ?? 0);
    if (parteMesa && parteMesa.quedan.length > 0) {
      // Se queda lo que falta por pagar, y la mesa sigue a la vista.
      const resto = { ...checkoutCheck, lines: parteMesa.quedan };
      await saveOpenCheck(resto);
      setActiveCheck(resto);
    } else {
      await deleteOpenCheck(checkoutCheck.id);
      setActiveCheck(null);
      setTpvView('tables');
    }
    setCheckoutCheck(null);
    setParteMesa(null);
    await loadChecks();
  };

  /** Lo que lleva una mesa, con el mismo cálculo que su factura. */
  const totalMesa = useCallback((c: OpenCheck) => resumenDe(c.lines, c.descuentoTicket ?? 0).total, [resumenDe]);
  const resumenMesa = useMemo(
    () => (activeCheck ? resumenDe(activeCheck.lines, activeCheck.descuentoTicket ?? 0) : null),
    [activeCheck, resumenDe],
  );
  const lineaEnEdicion = lineaEditada
    ? (activeCheck ? activeCheck.lines : cart).find(l => l.productId === lineaEditada) ?? null
    : null;
  const totalesDe = (r: typeof resumen) => ({ porLinea: r.lineas.map(l => l.total), total: r.total, ahorroTicket: r.ahorroTicketTotal });

  const showSessionGate = sessionChecked && !session && !sessionDismissed;

  if (settings && !isTpvEnabled(settings)) {
    return (
      <div className="empty-state" style={{ minHeight: '80vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--color-danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 'var(--space-4)' }}>
          <Store size={32} />
        </div>
        <h2 className="empty-state-title">Módulo TPV no activado</h2>
        {isTpvKiosk ? (
          <p className="empty-state-subtitle" style={{ maxWidth: 480, textAlign: 'center' }}>
            El Terminal Punto de Venta está desactivado para esta cuenta. Actívalo desde el panel de KlimaFacturas en otro equipo.
          </p>
        ) : (
          <>
            <p className="empty-state-subtitle" style={{ maxWidth: 460, textAlign: 'center', marginBottom: 'var(--space-6)' }}>
              El Terminal Punto de Venta (TPV) está desactivado para la configuración actual. Puedes activarlo libremente en cualquier momento.
            </p>
            <Link href="/ajustes" className="btn btn-primary">
              <SettingsIcon size={16} />
              Activar TPV en Ajustes
            </Link>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="tpv-shell">
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <header className="tpv-topbar">
        <div className="tpv-topbar-izq" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
          {/* Un cajero no tiene adónde salir: su perfil sólo ve el TPV. */}
          {!isTpvKiosk && perfilTpv?.rol !== 'cajero' && (
            <Link href="/dashboard" className="tpv-back-link">
              <ArrowLeft size={18} /> Salir del TPV
            </Link>
          )}
          {/* Quién cobra: a la vista, y desde aquí se cambia de cajero. */}
          <ChipPerfil directo />
          {/* Sin perfiles todavía: el camino para dar a cada cajero el suyo. */}
          {perfilesCargados && !perfilesEnUso && !isTpvKiosk && (
            <Link href="/equipo" className="btn btn-sm btn-ghost tpv-cajeros-link" title="Da a cada persona su perfil para saber quién cobra cada ticket">
              <UsersRound size={16} /> <span>Cajeros</span>
            </Link>
          )}
          {/* La ayuda va la primera de la barra y con su propio color: es
              el botón que se busca cuando algo no se sabe hacer, y buscarlo
              entre seis botones grises es justo lo que no se puede pedir
              con un cliente delante. */}
          <button
            className="btn btn-sm tpv-ayuda-boton"
            onClick={() => setAyudaOpen(true)}
            title="Pregunta lo que necesites sobre el mostrador"
          >
            <CircleHelp size={15} />
            <span>Ayuda</span>
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShortcutsOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)', color: 'var(--text-muted)' }}
            title="Ver atajos de teclado para cajero (F12)"
          >
            <Keyboard size={15} />
            <span>Atajos de teclado</span>
          </button>
          <div
            className={`tpv-scanner-status ${scanning ? 'is-scanning' : ''}`}
            title="Escáner de mostrador: escanea un código en cualquier momento, sin tocar nada"
          >
            <ScanBarcode size={14} />
            <span>{scanning ? 'Escaneando…' : 'Escáner'}</span>
          </div>
        </div>

        <div className="tpv-topbar-actions" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setTodaySalesOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}
            title="Ver histórico de ventas del turno y reimprimir tickets (F7)"
          >
            <Receipt size={15} style={{ color: 'var(--accent-500)' }} />
            <span>Tickets Hoy (F7)</span>
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setInsightsOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}
            title="Patrones de consumo: lo más vendido, picos por hora y alertas de reposición"
          >
            <TrendingUp size={15} style={{ color: 'var(--accent-500)' }} />
            <span>Patrones</span>
          </button>

          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setCustomItemOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}
          >
            <PlusCircle size={15} style={{ color: 'var(--accent-500)' }} />
            <span>Venta Libre (F4)</span>
          </button>

          {session ? (
            <button className="tpv-session-status is-open" onClick={() => setCajaOpen(true)}
              title="Caja: cómo va el turno (informe X), meter o sacar dinero y cerrar (F8)">
              <Unlock size={14} /> Caja abierta · F8
            </button>
          ) : (
            <button className="tpv-session-status" onClick={() => setSessionDismissed(false)}>
              <Lock size={14} /> Caja cerrada
            </button>
          )}
        </div>
      </header>

      <div className="tpv-main">
        <div className="tpv-left-panel">
          {settings?.tpvMode === 'restaurante' && (
            <div className="tpv-view-tabs">
              <button
                className={`tpv-view-tab${tpvView === 'products' ? ' is-active' : ''}`}
                onClick={() => setTpvView('products')}
              >
                <Store size={15} /> Productos
              </button>
              <button
                className={`tpv-view-tab${tpvView === 'tables' ? ' is-active' : ''}`}
                onClick={() => { setTpvView('tables'); loadChecks().then(); }}
              >
                <Armchair size={15} /> Mesas
              </button>
            </div>
          )}
          {(tpvView === 'products' || settings?.tpvMode !== 'restaurante') ? (
            <TpvProductGrid
              products={products}
              categories={categories}
              mode={settings?.tpvMode ?? defaultTpvModeForSector(settings?.sector ?? 'tienda')}
              onSelectProduct={handleSelectProduct}
              onScan={handleScan}
              onOpenCustomItem={() => setCustomItemOpen(true)}
              onOpenQuickCreateProduct={(code) => {
                setQuickCreateBarcode(code || '');
                setQuickCreateOpen(true);
              }}
              searchInputRef={searchInputRef}
              multiplicador={multiplicador}
              onMultiplicador={setMultiplicador}
            />
          ) : (
            <TpvTables
              checks={checks}
              onCreateCheck={handleOpenTable}
              onOpenCheck={handleSelectCheck}
              totalDe={totalMesa}
            />
          )}
        </div>
        {activeCheck && resumenMesa ? (
          <TpvCart
            tableMode
            title={`Mesa ${activeCheck.tableId}`}
            onSalirMesa={() => void salirDeMesa()}
            lines={activeCheck.lines}
            totales={totalesDe(resumenMesa)}
            ofertas={ofertasDe(resumenMesa)}
            onIncrement={pid => incCheckLine(pid)}
            onDecrement={pid => decCheckLine(pid)}
            onRemove={pid => removeCheckLine(pid)}
            onEditLine={setLineaEditada}
            descuentoTicket={activeCheck.descuentoTicket ?? 0}
            onDescuentoTicket={d => updateCheck(c => ({ ...c, descuentoTicket: d }))}
            onClear={clearCheckLines}
            onHold={() => {}}
            onCheckout={() => {
              setCheckoutCheck(activeCheck);
              setParteMesa(null);
              setCheckoutOpen(true);
            }}
            heldCount={0}
            onShowHeld={() => {}}
            acciones={
              <>
                <button
                  type="button"
                  className={`btn btn-secondary ${pendienteDeCocina(activeCheck.lines, activeCheck.anuladas).length ? 'is-pendiente' : ''}`}
                  onClick={() => setComandaOpen(true)}
                >
                  <ChefHat size={15} /> Comanda
                  {pendienteDeCocina(activeCheck.lines, activeCheck.anuladas).length > 0 && (
                    <b className="tpv-cart-contador">{pendienteDeCocina(activeCheck.lines, activeCheck.anuladas).length}</b>
                  )}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setDividirOpen(true)} disabled={activeCheck.lines.length < 2 && (activeCheck.lines[0]?.quantity ?? 0) < 2}>
                  <Split size={15} /> Cobrar una parte
                </button>
              </>
            }
          />
        ) : (
        <TpvCart
          lines={cart}
          totales={totalesDe(resumen)}
          onIncrement={incrementLine}
          onDecrement={decrementLine}
          onRemove={removeLine}
          onEditLine={setLineaEditada}
          descuentoTicket={descuentoTicket}
          onDescuentoTicket={setDescuentoTicket}
          onClear={clearCart}
          onHold={holdSale}
          onCheckout={() => setCheckoutOpen(true)}
          heldCount={heldSales.length}
          onShowHeld={() => setHeldListOpen(true)}
          ofertas={ofertasParaElCarrito}
        />
        )}
      </div>

      {todaySalesOpen && (
        <TpvTodaySalesModal
          sesionId={session?.id}
          onReprint={(inv) => {
            setTodaySalesOpen(false);
            setLastSale({ invoice: inv });
          }}
          onClose={() => setTodaySalesOpen(false)}
        />
      )}

      {insightsOpen && (
        <TpvInsightsModal onClose={() => setInsightsOpen(false)} />
      )}

      {weightProduct && (
        <TpvWeightModal
          product={weightProduct}
          onAdd={handleAddWeight}
          onClose={() => setWeightProduct(null)}
        />
      )}

      {checkoutOpen && (
        checkoutCheck ? (
          <TpvCheckout
            total={resumenDe(parteMesa?.cobrar ?? checkoutCheck.lines, checkoutCheck.descuentoTicket ?? 0).total}
            concepto={`Mesa ${checkoutCheck.tableId}${parteMesa ? ' · una parte' : ''}`}
            onConfirm={handleChargeCheck}
            onClose={() => { setCheckoutOpen(false); setCheckoutCheck(null); setParteMesa(null); }}
          />
        ) : (
          <TpvCheckout total={total} onConfirm={c => handleConfirmCheckout(c)} onClose={() => setCheckoutOpen(false)} />
        )
      )}

      {lineaEnEdicion && (
        <TpvLineEditor
          line={lineaEnEdicion}
          notasRapidas={settings?.tpvMode === 'restaurante' ? ['Para llevar', 'Sin gluten', 'Poco hecho', 'Al punto', 'Sin cebolla', 'Primero', 'Segundo'] : []}
          onSave={cambios => {
            if (activeCheck) void updateCheckLine(lineaEnEdicion.productId, cambios);
            else updateLine(lineaEnEdicion.productId, cambios);
            setLineaEditada(null);
          }}
          onRemove={() => {
            if (activeCheck) void removeCheckLine(lineaEnEdicion.productId);
            else removeLine(lineaEnEdicion.productId);
            setLineaEditada(null);
          }}
          onClose={() => setLineaEditada(null)}
        />
      )}

      {comandaOpen && activeCheck && (
        <TpvComanda
          mesa={activeCheck.tableId}
          lineas={pendienteDeCocina(activeCheck.lines, activeCheck.anuladas)}
          onEnviada={impresa => void comandaEnviada(impresa)}
          onClose={() => setComandaOpen(false)}
        />
      )}

      {dividirOpen && activeCheck && (
        <TpvDividirCuenta
          mesa={activeCheck.tableId}
          lineas={activeCheck.lines}
          totalDe={ls => resumenDe(ls, activeCheck.descuentoTicket ?? 0).total}
          onCobrar={(cobrar, quedan) => {
            setParteMesa({ cobrar, quedan });
            setCheckoutCheck(activeCheck);
            setDividirOpen(false);
            setCheckoutOpen(true);
          }}
          onClose={() => setDividirOpen(false)}
        />
      )}

      {customItemOpen && (
        <TpvCustomItemModal onAdd={handleAddCustomItem} onClose={() => setCustomItemOpen(false)} />
      )}

      {quickCreateOpen && (
        <TpvQuickCreateProductModal
          initialBarcode={quickCreateBarcode}
          categories={categories}
          onCreated={handleProductCreated}
          onClose={() => setQuickCreateOpen(false)}
        />
      )}

      {ayudaOpen && (
        <TpvAyudaModal
          onClose={() => setAyudaOpen(false)}
          contexto={{
            lineas: cart.length,
            total,
            cajaAbierta: Boolean(session),
            aparcadas: heldSales.length,
            modo: settings?.tpvMode ?? 'tienda',
            sinConexion: typeof navigator !== 'undefined' && !navigator.onLine,
          }}
        />
      )}

      {shortcutsOpen && (
        <TpvKeyboardHelpModal onClose={() => setShortcutsOpen(false)} />
      )}

      {lastSale && settings && (
        <TpvTicket
          invoice={lastSale.invoice}
          settings={settings}
          cashGiven={lastSale.cashGiven}
          cambio={lastSale.cambio}
          recienCobrada={lastSale.recienCobrada}
          onNewSale={() => setLastSale(null)}
        />
      )}

      {showSessionGate && (
        <TpvCashSession
          mode="open"
          onSubmit={handleOpenSession}
          onSkip={() => setSessionDismissed(true)}
        />
      )}

      {cashModalMode === 'close' && session && (
        <TpvCashSession
          mode="close"
          session={session}
          onSubmit={handleCloseSession}
          onDone={finishClosingSession}
          datosTurno={turnoActual}
          informe={cashModalMode === 'close' ? informeZ : undefined}
          settings={settings ?? undefined}
        />
      )}

      {cajaOpen && session && settings && (
        <TpvCaja
          session={session}
          settings={settings}
          cargarFacturas={facturasDelTurno}
          onCerrarCaja={() => { setCajaOpen(false); setCashModalMode('close'); }}
          onClose={() => setCajaOpen(false)}
        />
      )}

      {heldListOpen && (
        <TpvDialogo
          titulo="Ventas aparcadas"
          subtitulo={heldSales.length ? `${heldSales.length} en espera · toca una para seguir cobrándola` : 'Ninguna en espera'}
          icono={<List size={20} />}
          ancho="md"
          onClose={() => setHeldListOpen(false)}
        >
          {heldSales.length === 0 ? (
            <div className="tpvx-vacio">
              <List size={28} />
              <strong>No hay ventas aparcadas</strong>
              <span>Aparca una venta para atender a otro cliente y recupérala aquí después.</span>
            </div>
          ) : (
            <ul className="tpvx-lista">
              {heldSales.map(h => {
                const importe = h.lines.reduce((suma, l) => {
                  const base = l.quantity * l.unitPrice * (1 - (l.discountPercent || 0) / 100);
                  return suma + base * (1 + (l.taxRate || 0) / 100);
                }, 0);
                const unidades = h.lines.reduce((suma, l) => suma + l.quantity, 0);
                return (
                  <li key={h.id}>
                    <button type="button" className="tpvx-lista-abrir" onClick={() => resumeHeld(h.id)}>
                      <span className="tpvx-lista-titulo">{h.label}</span>
                      <span className="tpvx-lista-meta">
                        {unidades} {unidades === 1 ? 'artículo' : 'artículos'} · {h.lines.slice(0, 3).map(l => l.productName).join(', ')}{h.lines.length > 3 ? '…' : ''}
                      </span>
                    </button>
                    <strong className="tpvx-lista-importe">{formatCurrency(importe)}</strong>
                    <button type="button" className="tpvx-lista-quitar" onClick={() => discardHeld(h.id)} title="Descartar esta venta" aria-label="Descartar esta venta">
                      <X size={16} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </TpvDialogo>
      )}
      {paywallState && (
        <SubscriptionPaywallModal
          title={paywallState.title}
          description={paywallState.description}
          requiredPlan={paywallState.requiredPlan}
          onClose={() => setPaywallState(null)}
        />
      )}
    </div>
  );
}
