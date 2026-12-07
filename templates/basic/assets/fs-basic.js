'use strict';

var foxsell_js = require('https://cdn.jsdelivr.net/npm/@foxsell/foxsell-js@0/dist/foxsell.js');

const defaultLocales = {
  addToBundle: 'Add to Bundle',
  outOfStock: 'Out of Stock',
  unavailable: 'Unavailable',
  addon: 'Add on',
  free: 'Free',
};

class FoxSellMixMatch extends HTMLElement {
  connectedCallback() {
    if (this.foxsell) return;
    this.data = JSON.parse(this.querySelector('script[data-config]').textContent);
    const locales = Object.fromEntries(
      Object.entries(this.data.locales ?? {}).filter(([, value]) => value)
    );
    this.data.locales = { ...defaultLocales, ...locales };
    this.inventoryStore = this.buildInventoryStore(this);
    this.currencyFormat = this.data.currencyFormat;
    this.initCurrencyFormatter();
    this.foxsell = new foxsell_js.FoxSell({
      config: this.data.config,
      additionalSettings: this.data.additionalSettings ?? {},
      hooks: {
        getInventory: (variantId) => this.inventoryStore.get(String(variantId)),
      },
    });
    this.watchSummaryHeight();
    this.bindSummaryToggle();
  }

  bindSummaryToggle() {
    const summary = this.querySelector('.fs-bundle-summary');
    const button = summary?.querySelector('.fs-bundle-summary-toggle');
    const details = summary?.querySelector('.fs-bundle-summary-details');
    const disclosure = details?.querySelector('summary');
    if (!button || !details || !disclosure) return;

    const label = (open) => (open ? 'Hide bundle items' : 'Show bundle items');
    const sync = () => {
      const open = details.open;
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', label(open));
    };
    const desktop = window.matchMedia('(min-width: 768px)');

    disclosure.addEventListener('click', (event) => {
      event.preventDefault();
    });

    button.addEventListener('click', () => {
      if (desktop.matches) return;
      details.open = !details.open;
    });

    details.addEventListener('toggle', () => {
      sync();
      this.placeSummary();
    });

    this.summaryEl = summary;
    summary.foxsellHost = this;
    this.summaryDetails = details;
    this.onSummaryDesktop = () => {
      if (desktop.matches) details.open = true;
      sync();
      this.placeSummary();
    };
    this.summaryDesktop = desktop;
    desktop.addEventListener('change', this.onSummaryDesktop);
    this.onSummaryDesktop();
  }

  placeSummary() {
    const summary = this.summaryEl;
    const details = this.summaryDetails;
    if (!summary || !details || !this.summaryDesktop) return;

    const mobileOpen = !this.summaryDesktop.matches && details.open;
    if (mobileOpen) {
      const root = overlayRoot();
      if (summary.parentElement !== root) {
        this.summaryAnchor = document.createElement('span');
        this.summaryAnchor.hidden = true;
        summary.before(this.summaryAnchor);
        root.append(summary);
      }
      syncOverlayChrome();
      return;
    }

    if (this.summaryAnchor) {
      this.summaryAnchor.replaceWith(summary);
      this.summaryAnchor = null;
    }
    syncOverlayChrome();
  }

  watchSummaryHeight() {
    const summary = this.querySelector('.fs-bundle-summary');
    if (!summary) return;

    const apply = () => {
      document.documentElement.style.setProperty('--fs-summary-height', `${summary.offsetHeight}px`);
    };

    apply();
    this.summarySize = new ResizeObserver(apply);
    this.summarySize.observe(summary);
  }

  disconnectedCallback() {
    this.summarySize?.disconnect();
    this.summaryDesktop?.removeEventListener('change', this.onSummaryDesktop);
    if (this.summaryDetails) this.summaryDetails.open = false;
    this.placeSummary();
    document.documentElement.style.removeProperty('--fs-summary-height');
  }

  buildInventoryStore(root) {
    const store = new Map();

    for (const tag of root.querySelectorAll('script[data-variants]')) {
      let data;
      try {
        data = JSON.parse(tag.textContent);
      } catch (err) {
        console.warn('[fs-mix-match] bad variants JSON for product', tag.dataset.productId, err);
        continue;
      }

      for (const v of data.variants || []) {
        store.set(String(v.id), {
          available: v.available,
          inventory_quantity: v.inventory_quantity,
          inventory_policy: v.inventory_policy,
          inventory_management: v.inventory_management,
        });
      }
    }

    return store;
  }

  initCurrencyFormatter() {
    window.foxsell = window.foxsell || {};
    window.foxsell.formatMoney = (cents, format = this.currencyFormat) => {
      if (typeof cents === 'string') {
        cents = cents.replace('.', '');
      }
      const currencyRate = window.Shopify?.currency?.rate ?? 1;
      cents *= currencyRate;
      const placeholderRegex = /\{\{\s*(\w+)\s*\}\}/;
      const formatWithDelimiters = (number, precision = 2, thousands = ',', decimal = '.') => {
        if (isNaN(number) || number == null) {
          return 0;
        }
        number = (number / 100).toFixed(precision);
        const [dollars, cents] = number.split('.');
        const dollarsAmount = dollars.replace(/(\d)(?=(\d{3})+(?!\d))/g, `$1${thousands}`);
        const centsAmount = cents ? `${decimal}${cents}` : '';
        return dollarsAmount + centsAmount;
      };
      let value = '';
      const formatKey = format.match(placeholderRegex)?.[1];
      switch (formatKey) {
        case 'amount':
          value = formatWithDelimiters(cents, 2);
          break;
        case 'amount_no_decimals':
          value = formatWithDelimiters(cents, 0);
          break;
        case 'amount_with_space_separator':
          value = formatWithDelimiters(cents, 2, ' ', '.');
          break;
        case 'amount_with_comma_separator':
          value = formatWithDelimiters(cents, 2, '.', ',');
          break;
        case 'amount_with_apostrophe_separator':
          value = formatWithDelimiters(cents, 2, "'", '.');
          break;
        case 'amount_no_decimals_with_comma_separator':
          value = formatWithDelimiters(cents, 0, '.', ',');
          break;
        case 'amount_no_decimals_with_space_separator':
          value = formatWithDelimiters(cents, 0, ' ');
          break;
        case 'amount_no_decimals_with_apostrophe_separator':
          value = formatWithDelimiters(cents, 0, "'");
          break;
      }
      return format.replace(placeholderRegex, value);
    };
  }
}

function mixMatchHost(element) {
  return element.closest('fs-mix-match') || element.closest('fs-bundle-summary')?.foxsellHost;
}

function syncOverlayChrome() {
  const productOpen = !!document.querySelector('fs-product-panel.is-open');
  const root = document.querySelector('.fs-overlay-root');
  const summaryParked = !!root?.querySelector('.fs-bundle-summary');
  if (!productOpen && !summaryParked) {
    if (root) root.querySelector('.fs-overlay-backdrop').hidden = true;
    document.documentElement.classList.remove('fs-overlay-open');
    return;
  }

  const live = overlayRoot();
  const backdrop = live.querySelector('.fs-overlay-backdrop');
  backdrop.hidden = false;
  backdrop.setAttribute('aria-label', productOpen ? 'Hide product information' : 'Hide bundle items');
  document.documentElement.classList.add('fs-overlay-open');
}

function overlayRoot() {
  const existing = document.querySelector('.fs-overlay-root');
  if (existing) return existing;

  const root = document.createElement('div');
  root.className = 'fs-overlay-root';
  const backdrop = document.createElement('button');
  backdrop.type = 'button';
  backdrop.className = 'fs-overlay-backdrop';
  backdrop.hidden = true;
  backdrop.setAttribute('aria-label', 'Hide bundle items');
  backdrop.addEventListener('click', () => {
    const panel = document.querySelector('fs-product-panel.is-open');
    if (panel) {
      panel.close();
      return;
    }
    const parked = root.querySelector('.fs-bundle-summary-details');
    if (parked) parked.open = false;
  });
  root.append(backdrop);
  document.body.append(root);
  return root;
}

const ADDONS = '__addons__';

function nonAddonCount(foxsell) {
  return foxsell.bundle.items
    .filter((item) => item.category.title !== ADDONS)
    .reduce((sum, item) => sum + item.quantity, 0);
}

function productCeiling(foxsell, quantityRules) {
  const highest = Math.max(...foxsell.config.options.map((option) => option.quantity));
  if (foxsell.bundle.optionSelection === 'manual') {
    return foxsell.getCurrentOption().quantity;
  }
  if (foxsell.getCurrentOption().price.strategy === 'fixed_pricing') return highest;
  if (quantityRules?.max === 'no_cap') return Infinity;
  return highest;
}

function configuredMax(foxsell, categoryId) {
  return foxsell.getCategory(categoryId).quantityRules.max;
}

function sharedProductMax(foxsell, categoryId, quantityRules) {
  const quantity = foxsell.getCategory(categoryId).quantity;
  const ceiling = productCeiling(foxsell, quantityRules);
  if (!Number.isFinite(ceiling)) return Infinity;
  return quantity + Math.max(0, ceiling - nonAddonCount(foxsell));
}

function variantValue(variants, variantId) {
  if (!variants || variantId == null) return;
  const gid = `gid://shopify/ProductVariant/${variantId}`;
  return variants[variantId] ?? variants[String(variantId)] ?? variants[Number(variantId)] ?? variants[gid];
}

function hasVariant(variants, variantId) {
  return variantValue(variants, variantId) != null;
}

function variantAllowed(variants, variantId) {
  return hasVariant(variants, variantId);
}

function discountedUnit(price, pricing, active) {
  if (!active || pricing?.strategy !== 'dynamic_pricing') return price;
  return Math.round(price * (1 - pricing.value / 100));
}

function addonAllowed(foxsell, productId, variantId) {
  if (!foxsell.qao || variantId == null) return true;
  const option = foxsell.getCurrentOption?.();
  const products = option?.addOnProducts?.length
    ? option.addOnProducts
    : (foxsell.config.addOnProducts ?? []).map((id) => ({
      id,
      variants: foxsell.config.addOnProductProperties?.[id]?.variants ?? {},
    }));
  const product = products.find((entry) => entry.id === productId);
  return hasVariant(product?.variants, variantId);
}

function bundleVariantQuantity(foxsell, variantId) {
  return foxsell.bundle.items
    .filter((item) => item.variantId === String(variantId))
    .reduce((sum, item) => sum + item.quantity, 0);
}

function variantInStock(foxsell, variant) {
  if (!variant || variant.inventory_management == null) return true;
  if (variant.inventory_policy === 'continue') return true;
  return bundleVariantQuantity(foxsell, variant.id) + 1 <= variant.inventory_quantity;
}

function categoryVariantQuantity(foxsell, categoryId, variantId) {
  if (variantId == null || !categoryId) return 0;
  return foxsell.getCategory(categoryId).items
    .filter((item) => String(item.variantId) === String(variantId))
    .reduce((sum, item) => sum + item.quantity, 0);
}

function variantAddState(foxsell, {
  categoryId,
  variant,
  allowedVariants,
  isAddon,
  productId,
  quantityRules,
}) {
  const variantId = variant?.id;
  const { quantity, max } = categoryLimit(foxsell, categoryId, quantityRules);
  const inCategory = variantAllowed(allowedVariants, variantId);
  const permitted = isAddon ? addonAllowed(foxsell, productId, variantId) : true;
  const inStock = variantInStock(foxsell, variant);
  const notAllowed = !permitted || !inCategory;
  const atLimit = quantity >= max;
  return {
    permitted,
    notAllowed,
    inStock,
    blocked: notAllowed || !inStock || atLimit,
  };
}

function categoryLimit(foxsell, categoryId, quantityRules) {
  const quantity = foxsell.getCategory(categoryId).quantity;
  const max = categoryId === ADDONS || !foxsell.qao
    ? configuredMax(foxsell, categoryId)
    : sharedProductMax(foxsell, categoryId, quantityRules);
  return { quantity, max };
}

class FoxSellProductCard extends HTMLElement {
  constructor() {
    super();
    this.boundRefresh = this.refresh.bind(this);
    this.boundOnAdd = this.onAdd.bind(this);
  }

  connectedCallback() {
    this.foxsell = this.closest('fs-mix-match').foxsell;
    this.isAddon = this.dataset.addon === 'true';
    this.productId = Number(this.dataset.productId);
    this.variantSelector = this.querySelector(':scope > fs-variant-radio, :scope > fs-variant-select');
    this.addButton = this.querySelector(':scope > fs-quantity-buttons .fs-add-to-bundle');
    this.panel = this.querySelector('fs-product-panel');
    if (this.panel) this.panel.productCard = this;
    this.panelSelector = this.panel?.querySelector('fs-variant-radio, fs-variant-select');
    this.panelAddButton = this.panel?.querySelector('.fs-add-to-bundle');
    this.infoButton = this.querySelector('.fs-product-info');
    this.boundInfo = () => this.onInfo();
    this.boundPanelVariant = () => this.copyVariant(this.panelSelector, this.variantSelector);
    this.addEventListener('variant-change', this.boundRefresh);
    this.panel?.addEventListener('variant-change', this.boundPanelVariant);
    this.addButton?.addEventListener('click', this.boundOnAdd);
    this.panelAddButton?.addEventListener('click', this.boundOnAdd);
    this.infoButton?.addEventListener('click', this.boundInfo);
    this.foxsell.on('foxsell:bundle:update', this.boundRefresh);
    this.updateAddButton();
  }

  disconnectedCallback() {
    this.removeEventListener('variant-change', this.boundRefresh);
    this.panel?.removeEventListener('variant-change', this.boundPanelVariant);
    this.addButton?.removeEventListener('click', this.boundOnAdd);
    this.panelAddButton?.removeEventListener('click', this.boundOnAdd);
    this.infoButton?.removeEventListener('click', this.boundInfo);
    this.foxsell?.off('foxsell:bundle:update', this.boundRefresh);
    if (this.panel?.classList.contains('is-open')) this.panel.close({ restoreFocus: false, immediate: true });
  }

  onInfo() {
    if (!this.panel) return;
    if (this.panel.classList.contains('is-open')) this.panel.close();
    else this.panel.open(this.infoButton);
  }

  refresh(event) {
    if (event?.target === this.variantSelector) this.copyVariant(this.variantSelector, this.panelSelector);
    this.updatePrice();
    this.updateAddButton();
  }

  copyVariant(from, to) {
    if (!from || !to || from === to || this.syncingVariant) return;
    this.syncingVariant = true;
    const fromFields = [...from.querySelectorAll('fieldset')];
    const toFields = [...to.querySelectorAll('fieldset')];
    fromFields.forEach((field, index) => {
      const target = toFields[index];
      if (!target) return;
      const select = field.querySelector('select');
      const targetSelect = target.querySelector('select');
      if (select && targetSelect) {
        targetSelect.value = select.value;
        return;
      }
      const checked = field.querySelector('input:checked');
      const match = checked && target.querySelector(`input[value="${CSS.escape(checked.value)}"]`);
      if (match) match.checked = true;
    });
    to.dispatchEvent(new Event('change', { bubbles: true }));
    this.syncingVariant = false;
  }

  updateAddButton() {
    if (!this.addButton) return;
    const state = variantAddState(this.foxsell, {
      categoryId: this.dataset.category,
      variant: this.variantSelector?.currentVariant,
      allowedVariants: this.variantSelector?.getVariantData?.().allowed_variants,
      isAddon: this.isAddon,
      productId: this.productId,
      quantityRules: this.closest('fs-mix-match')?.data?.additionalSettings?.quantity_rules,
    });
    if (this.isAddon && !state.permitted) this.dataset.available = 'false';
    else this.removeAttribute('data-available');
    const labels = this.closest('fs-mix-match').data.locales;
    const text = state.notAllowed
      ? labels.unavailable
      : !state.inStock
        ? labels.outOfStock
        : labels.addToBundle;
    for (const button of [this.addButton, this.panelAddButton]) {
      if (!button) continue;
      button.disabled = state.blocked;
      button.textContent = text;
    }
  }

  onAdd() {
    const foxsell = this.closest('fs-mix-match')?.foxsell;
    const variant = this.variantSelector?.currentVariant;
    if (!foxsell || !variant) return;

    try {
      foxsell.addItem({
        variantId: variant.id,
        quantity: 1,
        categoryId: this.dataset.category,
      });
    } catch (error) {
      console.error(error);
    }
  }

  addonPrice(variantId) {
    const option = this.foxsell.getCurrentOption?.();
    const fromOption = option?.addOnProducts?.find((product) => product.id === this.productId);
    const fromBundle = this.foxsell.config.addOnProductProperties?.[this.productId];
    const optionPrice = variantValue(fromOption?.variants, variantId);
    const basePrice = variantValue(fromBundle?.variants, variantId);
    return { price: optionPrice ?? basePrice, base: basePrice };
  }

  getPrice(variantId) {
    if (this.isAddon) return this.addonPrice(variantId).price;
    const variants = this.variantSelector.getVariantData().allowed_variants ?? {};
    return variantValue(variants, variantId);
  }

  priceForCurrentOption(price) {
    if (this.isAddon) return price;
    const bundle = this.foxsell.bundle;
    return discountedUnit(price, bundle.currentOption?.price, bundle.currentOption && bundle.validity.items);
  }

  updatePrice() {
    const variant = this.variantSelector?.currentVariant;
    if (!variant) return;

    const price = this.getPrice(variant.id);
    const priceEl = this.querySelector('[data-price]');
    if (!priceEl || price == null) return;

    const discounted = this.priceForCurrentOption(price);
    const addonBase = this.isAddon ? this.addonPrice(variant.id).base : null;
    const comparePrice = this.isAddon && addonBase != null && addonBase !== discounted ? addonBase : price;
    const formatted = window.foxsell.formatMoney(discounted * 100);
    const compareText = window.foxsell.formatMoney(comparePrice * 100);
    const free = this.isAddon && formatted === window.foxsell.formatMoney(0)
      ? this.closest('fs-mix-match').data.locales.free
      : null;
    const showCompare = discounted !== comparePrice;
    const priceEls = [...this.querySelectorAll('[data-price]')];
    if (this.panel && !this.contains(this.panel)) priceEls.push(...this.panel.querySelectorAll('[data-price]'));
    if (!priceEls.length) return;

    for (const priceNode of priceEls) {
      const inPanel = priceNode.closest('fs-product-panel');
      priceNode.textContent = inPanel && free ? free : formatted;
      const compareEl = priceNode.parentElement?.querySelector('[data-price-compare]');
      if (!compareEl) continue;
      compareEl.hidden = !showCompare;
      if (showCompare) compareEl.textContent = compareText;
    }
  }
}

class FoxSellVariantRadio extends HTMLElement {
  constructor() {
    super();

    this.boundOnVariantChange = this.onVariantChange.bind(this);
  }

  connectedCallback() {
    this.getVariantData();
    this.selectDefaultOptions();
    this.updateOptions();
    this.updateMasterId();
    this.addEventListener('change', this.boundOnVariantChange);
    this.dispatchEvent(new CustomEvent('variant-change', { bubbles: true }));
  }

  selectDefaultOptions() {
    for (const fieldset of this.querySelectorAll('fieldset')) {
      if (fieldset.querySelector('select') || fieldset.querySelector('input:checked')) continue;
      const first = fieldset.querySelector('input[type="radio"]');
      if (first) first.checked = true;
    }
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.boundOnVariantChange);
  }

  onVariantChange() {
    this.updateOptions();
    this.updateMasterId();
    this.dispatchEvent(new CustomEvent('variant-change', { bubbles: true }));
  }

  getVariantData() {
    if (this.variantData) return this.variantData;

    try {
      const data = JSON.parse(
        this.querySelector('script[type="application/json"]').textContent || '{}'
      );
      this.variantData = data;
    } catch (error) {
      console.error('Failed to parse variant data:', error);
      this.variantData = {};
    }
    return this.variantData;
  }

  updateMasterId() {
    this.currentVariant = this.getVariantData().variants.find(v =>
      v.options?.every((opt, i) => opt === this.options?.[i])
    );
  }

  updateOptions() {
    this.options = [...this.querySelectorAll('fieldset')].map(fs =>
      fs.querySelector('input:checked')?.getAttribute('value') ?? ''
    );
  }
}

class FoxSellVariantSelect extends FoxSellVariantRadio {
  updateOptions() {
    this.options = [...this.querySelectorAll('fieldset')].map(fs => {
      const select = fs.querySelector('select');
      if (select) return select.value;
      return fs.querySelector('input:checked')?.getAttribute('value') ?? '';
    });
  }
}

function cardContext(card) {
  const variantSelector = card.querySelector('fs-variant-radio') || card.querySelector('fs-variant-select');
  return {
    categoryId: card.dataset.category,
    variant: variantSelector?.currentVariant,
    allowedVariants: variantSelector?.getVariantData?.().allowed_variants,
    isAddon: card.dataset.addon === 'true',
    productId: Number(card.dataset.productId),
    quantityRules: card.closest('fs-mix-match')?.data?.additionalSettings?.quantity_rules,
  };
}

class FoxSellQuantityButtons extends HTMLElement {
  constructor() {
    super();
    this.boundRefresh = this.refresh.bind(this);
    this.boundOnClick = this.onClick.bind(this);
  }

  connectedCallback() {
    this.card = this.closest('fs-product-card') || this.closest('fs-product-panel')?.productCard;
    this.foxsell = this.closest('fs-mix-match')?.foxsell || this.card?.foxsell;
    this.addButton = this.querySelector('.fs-add-to-bundle');
    this.stepper = this.querySelector('.fs-quantity-stepper');
    this.quantityEl = this.querySelector('[data-quantity]');
    this.decreaseButton = this.querySelector('[data-decrease]');
    this.increaseButton = this.querySelector('[data-increase]');
    this.addEventListener('click', this.boundOnClick);
    this.card?.addEventListener('variant-change', this.boundRefresh);
    this.foxsell?.on('foxsell:bundle:update', this.boundRefresh);
    this.refresh();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.boundOnClick);
    this.card?.removeEventListener('variant-change', this.boundRefresh);
    this.foxsell?.off('foxsell:bundle:update', this.boundRefresh);
  }

  refresh() {
    if (!this.foxsell || !this.card || !this.addButton || !this.stepper) return;
    const context = cardContext(this.card);
    const quantity = categoryVariantQuantity(this.foxsell, context.categoryId, context.variant?.id);
    const showStepper = quantity > 0;
    this.addButton.hidden = showStepper;
    this.stepper.hidden = !showStepper;
    if (!showStepper) return;
    if (this.quantityEl) this.quantityEl.textContent = String(quantity);
    if (this.decreaseButton) this.decreaseButton.disabled = false;
    if (this.increaseButton) this.increaseButton.disabled = variantAddState(this.foxsell, context).blocked;
  }

  onClick(event) {
    const increase = event.target.closest('[data-increase]');
    const decrease = event.target.closest('[data-decrease]');
    if (!increase && !decrease) return;
    const { variant, categoryId } = cardContext(this.card);
    if (!this.foxsell || !variant || !categoryId) return;

    try {
      const line = { variantId: variant.id, quantity: 1, categoryId };
      if (increase) this.foxsell.addItem(line);
      else this.foxsell.removeItem(line);
    } catch (error) {
      console.error(error);
    }
  }
}

class FoxSellCategoryHeader extends HTMLElement {
  connectedCallback() {
    const mixMatch = this.closest('.fs-mix-match');
    this.foxsell = mixMatch.foxsell;
    this.categoryId = this.getAttribute('data-category');
    this.quantityEl = this.querySelector('[data-quantity]');

    this.handleBundleUpdate = this.handleBundleUpdate.bind(this);
    this.handleBundleUpdate();

    this.foxsell.on('foxsell:bundle:update', this.handleBundleUpdate);
  }

  disconnectedCallback() {
    this.foxsell.off('foxsell:bundle:update', this.handleBundleUpdate);
  }

  handleBundleUpdate() {
    if (!this.quantityEl) return;

    const { quantity, quantityRules } = this.foxsell.getCategory(this.categoryId);
    this.quantityEl.textContent = `(${quantity}/${quantityRules.max})`;
  }
}

const deleteIcon = `
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
  <path d="M10 11v6"/><path d="M14 11v6"/>
  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
  <path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
</svg>
`;

class FoxSellBundleLines extends HTMLElement {
  connectedCallback() {
    const mixMatch = mixMatchHost(this);
    if (!mixMatch) return;
    this.foxsell = mixMatch.foxsell;
    this.variantMap = this.buildVariantMap(mixMatch.data.products);
    this.boundBundleUpdate = this.renderLineItems.bind(this);
    this.renderLineItems();
    this.foxsell.on('foxsell:bundle:update', this.boundBundleUpdate);
    if (!this.boundClick) {
      this.boundClick = (event) => this.handleClick(event);
      this.addEventListener('click', this.boundClick);
    }
  }

  disconnectedCallback() {
    this.foxsell?.off('foxsell:bundle:update', this.boundBundleUpdate);
  }

  buildVariantMap(products) {
    const map = new Map();
    for (const product of products) {
      for (const variant of product.variants) {
        map.set(String(variant.id), { product, variant });
      }
    }
    return map;
  }

  renderLineItems() {
    const lines = this.foxsell.bundle.items;
    const html = lines.map(item => {
      const data = this.variantMap.get(item.variantId);
      if (!data) return '';
      return this.renderItem({ item, product: data.product, variant: data.variant });
    }).join('');

    this.querySelectorAll('li').forEach(li => li.remove());
    this.insertAdjacentHTML('beforeend', html);
  }

  escapeText(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  imageUrl(src) {
    if (!src) return '';
    const joiner = src.includes('?') ? '&' : '?';
    return `${src}${joiner}width=128`;
  }

  linePrice(item) {
    const bundle = this.foxsell.bundle;
    const isAddon = item.category.title === ADDONS;
    if (bundle.price.strategy === 'fixed_pricing' && !isAddon) return null;
    if (item.price == null) return null;

    const discounted = isAddon
      ? item.price
      : discountedUnit(item.price, bundle.price, bundle.validity.items);
    return {
      discounted,
      compare: discounted !== item.price ? item.price : null,
    };
  }

  formatMoney(amount) {
    return this.escapeText(window.foxsell.formatMoney(amount * 100));
  }

  renderItem({ item, product, variant }) {
    const imageSrc = this.imageUrl(variant.featured_image?.src || product.featured_image);
    const title = product.title;
    const subtitle = variant.title && variant.title !== 'Default Title' ? variant.title : '';
    const safeTitle = this.escapeText(title);
    const labels = mixMatchHost(this).data.locales;
    const isAddon = item.category.title === ADDONS;
    const quantity = item.quantity || 1;
    const price = this.linePrice(item);
    const formatted = price ? this.formatMoney(price.discounted) : '';
    const priceLabel = price && isAddon && formatted === this.formatMoney(0) ? this.escapeText(labels.free) : formatted;
    const priceHtml = price
      ? `<p class="fs-bundle-line-price">${price.compare != null ? `<s>${this.formatMoney(price.compare)}</s>` : ''}<span>${priceLabel}</span></p>`
      : '';
    return `
      <li class="fs-bundle-line">
        <div class="fs-bundle-line-media">
          ${imageSrc ? `<img src="${this.escapeText(imageSrc)}" alt="" width="64" height="64">` : ''}
        </div>
        <div class="fs-bundle-line-details">
          ${isAddon ? `<span class="fs-bundle-line-addon">${this.escapeText(labels.addon)}</span>` : ''}
          <span class="fs-bundle-line-title">${safeTitle}</span>
          ${subtitle ? `<span class="fs-bundle-line-subtitle">${this.escapeText(subtitle)}</span>` : ''}
          ${priceHtml}
        </div>
        <span class="fs-bundle-line-quantity">x ${quantity}</span>
        <button
          type="button"
          class="fs-button fs-button-tertiary fs-bundle-line-remove"
          data-remove="${item.variantId}"
          data-category="${this.escapeText(item.category.title)}"
          data-quantity="${quantity}"
          aria-label="Remove ${safeTitle}"
        >
          ${deleteIcon}
        </button>
      </li>
    `;
  }

  handleClick(e) {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    const variantId = btn.dataset.remove;
    const categoryId = btn.dataset.category;
    const quantity = btn.dataset.quantity;
    this.foxsell.removeItem({ variantId, categoryId, quantity });
  }
}

class FoxSellBundleProgress extends HTMLElement {
  connectedCallback() {
    const mixMatch = mixMatchHost(this);
    if (!mixMatch) return;
    this.foxsell = mixMatch.foxsell;
    this.boundUpdate = this.render.bind(this);
    this.render();
    this.foxsell.on('foxsell:bundle:update', this.boundUpdate);
  }

  disconnectedCallback() {
    this.foxsell?.off('foxsell:bundle:update', this.boundUpdate);
  }

  fillPercent(count, target) {
    if (target <= 0) return 100;
    return Math.min(100, (count / target) * 100);
  }

  nonQaoTarget() {
    return this.foxsell.config.categories.reduce(
      (sum, category) => sum + (category.quantity.minimum || 0),
      0
    );
  }

  bars() {
    const count = nonAddonCount(this.foxsell);
    if (this.foxsell.bundle.optionSelection === 'manual') {
      const manual = this.manualTarget();
      if (manual) {
        const empty = manual.max <= 0;
        return [{
          percent: this.fillPercent(manual.now, manual.max),
          max: empty ? 1 : manual.max,
          now: empty ? 1 : manual.now,
          price: manual.price,
        }];
      }
    }

    if (!this.foxsell.qao) {
      const target = this.nonQaoTarget();
      const full = target <= 0;
      return [{
        percent: this.fillPercent(count, target),
        max: full ? 1 : target,
        now: full ? 1 : Math.min(count, target),
        price: this.foxsell.config.settings.price,
      }];
    }

    const options = this.sortedOptions();
    return options.map((option, index) => {
      const start = index === 0 ? 0 : options[index - 1].quantity;
      const span = option.quantity - start;
      if (span <= 0) return { percent: 100, max: 1, now: 1, price: option.price };

      const filled = Math.min(Math.max(count - start, 0), span);
      return {
        percent: (filled / span) * 100,
        max: span,
        now: filled,
        price: option.price,
      };
    });
  }

  formatDiscount(price) {
    if (!price) return '';
    if (price.strategy === 'dynamic_pricing') return `${price.value}%`;
    if (price.strategy !== 'fixed_pricing') return '';
    return window.foxsell.formatMoney(price.value * 100);
  }

  sortedOptions() {
    return [...this.foxsell.config.options].sort((a, b) => a.quantity - b.quantity);
  }

  applyTemplate(template, bar, index, stepCount) {
    const values = {
      _maxSteps: String(stepCount),
      _currentStep: String(index + 1),
      _requiredQuantity: String(bar.max),
      _currentQuantity: String(bar.now),
      _remainingQuantity: String(Math.max(0, bar.max - bar.now)),
      _discount: this.formatDiscount(bar.price),
    };
    const tokens = Object.keys(values).sort((a, b) => b.length - a.length);
    return tokens.reduce((text, token) => text.replaceAll(token, values[token]), template);
  }

  caption(bars) {
    if (bars.length === 0) return '';
    const target = this.captionTarget(bars);
    const template = target.complete ? this.dataset.completedText : this.dataset.progressText;
    if (!template) return '';
    const stepCount = this.foxsell.qao ? this.foxsell.config.options.length : bars.length;
    return this.applyTemplate(template, target, target.index, stepCount);
  }

  captionTarget(bars) {
    if (this.foxsell.bundle.optionSelection === 'manual') {
      const manual = this.manualTarget();
      if (manual) return manual;
    }
    return this.autoTarget(bars);
  }

  autoTarget(bars) {
    const openIndex = bars.findIndex(bar => bar.percent < 100);
    const complete = openIndex === -1;
    const index = complete ? bars.length - 1 : openIndex;
    const bar = bars[index];
    return { complete, index, max: bar.max, now: bar.now, price: bar.price };
  }

  manualTarget() {
    const option = this.foxsell.bundle.currentOption;
    if (!option) return null;
    const options = this.sortedOptions();
    const index = Math.max(0, options.findIndex(item => item.variantId === option.variantId));
    const count = nonAddonCount(this.foxsell);
    const required = option.quantity;
    return {
      complete: count >= required,
      index,
      max: required,
      now: Math.min(count, required),
      price: option.price,
    };
  }

  render() {
    const bars = this.bars();
    const text = this.caption(bars);
    const tracks = bars.map(({ percent, max, now }) => `
      <div class="fs-bundle-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${now}">
        <div class="fs-bundle-progress-fill" style="width: ${percent}%"></div>
      </div>
    `).join('');

    this.innerHTML = `<div class="fs-bundle-progress-bars">${tracks}</div>`;
    if (!text) return;

    const caption = document.createElement('p');
    caption.className = 'fs-bundle-progress-text';
    caption.textContent = text;
    this.prepend(caption);
  }
}

class FoxSellBundleOptions extends HTMLElement {
  connectedCallback() {
    const mixMatch = mixMatchHost(this);
    if (!mixMatch) return;
    this.foxsell = mixMatch.foxsell;

    this.boundUpdate = this.handleBundleUpdate.bind(this);
    this.handleBundleUpdate();
    this.foxsell.on('foxsell:bundle:update', this.boundUpdate);
    if (!this.boundClick) {
      this.boundClick = (event) => this.handleClick(event);
      this.addEventListener('click', this.boundClick);
    }
  }

  disconnectedCallback() {
    this.foxsell?.off('foxsell:bundle:update', this.boundUpdate);
  }

  handleBundleUpdate() {
    const currentOptionId = this.foxsell.bundle.currentOption?.variantId;

    for (const btn of this.querySelectorAll('[data-option-id]')) {
      const isSelected = Number(btn.dataset.optionId) === currentOptionId;
      btn.classList.toggle('fs-bundle-option-selected', isSelected);
      btn.setAttribute('aria-pressed', isSelected);
    }
  }

  handleClick(e) {
    const btn = e.target.closest('[data-option-id]');
    if (!btn) return;
    this.foxsell.selectOption(btn.dataset.optionId);
  }
}

class FoxSellProductForm extends HTMLElement {
  constructor() {
    super();
    this.errorMessages = {
      cartAddFailed: 'There was an error adding the item to the cart',
      outOfStock: 'Some of the items are out of stock',
    };
  }

  connectedCallback() {
    const mixMatch = mixMatchHost(this);
    if (!mixMatch) return;
    this.foxsell = mixMatch.foxsell;
    this.form = this.querySelector('form');
    this.button = this.querySelector('button[type="submit"]');
    this.boundUpdate = this.update.bind(this);
    this.update();
    this.foxsell.on('foxsell:bundle:update', this.boundUpdate);
    this.addEventListener('submit', this.handleSubmit);
  }

  disconnectedCallback() {
    this.foxsell?.off('foxsell:bundle:update', this.boundUpdate);
    this.removeEventListener('submit', this.handleSubmit);
  }

  setValue(name, value) {
    const field = this.form?.elements.namedItem(name);
    if (field) field.value = value;
  }

  update() {
    const bundle = this.foxsell.bundle;
    const variantId = this.foxsell.qao
      ? this.foxsell.getCurrentOption().variantId
      : this.dataset.variantId;

    this.setValue('id', variantId);
    this.setValue(
      'properties[__foxsell:dynamic_add_on_bundle_id]',
      `${this.foxsell.bundleId}_${Date.now()}`,
    );
    this.setValue(
      'properties[__foxsell:dynamic_add_on_bundle_items]',
      JSON.stringify(this.selectedItems()),
    );
    this.setValue(
      'properties[__foxsell:dynamic_add_on_bundle_savings]',
      this.formatMoney(bundle.price?.discount ?? 0),
    );
    this.updateLabel(bundle);
    if (this.button) this.button.disabled = !bundle.isValid;
  }

  formatMoney(amount) {
    return window.foxsell.formatMoney(amount * 100);
  }

  updateLabel(bundle) {
    if (!this.button) return;
    const price = bundle.price ?? {};
    const total = price.total ?? 0;
    const subtotal = price.subtotal ?? 0;
    const totalEl = this.button.querySelector('[data-total]');
    const compareEl = this.button.querySelector('[data-compare]');
    if (totalEl) totalEl.textContent = this.formatMoney(total);
    if (!compareEl) return;
    const showCompare = subtotal > total;
    compareEl.hidden = !showCompare;
    if (showCompare) compareEl.textContent = this.formatMoney(subtotal);
  }

  selectedItems() {
    return this.foxsell.bundle.items.map((item) => {
      const addon = item.category.title === ADDONS;
      return {
        variantId: Number(item.variantId),
        quantity: item.quantity,
        category: addon ? '' : item.category.title,
        type: addon ? 'addOns' : 'product',
      };
    });
  }

  getLineAttributes(formData) {
    const attributes = [];
    for (const [name, value] of formData.entries()) {
      const match = name.match(/^properties\[(.+)\]$/);
      const key = match?.[1];
      if (!key || value === '') continue;
      attributes.push({ key, value });
    }
    return attributes;
  }

  showError(error) {
    const errorElement = this.querySelector('.foxsell-product-form__error');
    if (errorElement) {
      errorElement.textContent = error.message;
      errorElement.classList.add('active');
    }
  }

  clearError() {
    const errorElement = this.querySelector('.foxsell-product-form__error');
    if (errorElement) {
      errorElement.textContent = '';
      errorElement.classList.remove('active');
    }
  }

  async handleSubmit(event) {
    event.preventDefault();
    this.clearError();

    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;

    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;

    const formData = new FormData(form);
    const updateCart = window.Shopify?.actions?.updateCart;

    try {
      if (updateCart && !updateCart.isDefault()) {
        const result = await updateCart({
          lines: [{
            merchandiseId: `gid://shopify/ProductVariant/${formData.get('id')}`,
            quantity: parseInt(String(formData.get('quantity') ?? '1'), 10),
            attributes: this.getLineAttributes(formData),
          }],
        });

        if (result.warnings?.length || result.userErrors?.length) {
          const warnings = result.warnings || [];
          const userErrors = result.userErrors || [];

          if (userErrors.length) {
            throw new Error(this.errorMessages.cartAddFailed);
          }

          const warning = warnings.find((item) => {
            return item.code === 'MERCHANDISE_OUT_OF_STOCK' || item.code === 'MERCHANDISE_NOT_ENOUGH_STOCK';
          });

          if (warning) {
            throw new Error(this.errorMessages.outOfStock);
          }
        }
        await window.Shopify.actions.openCart();
      } else {
        await this.formSubmit(formData);
      }
    } catch (error) {
      this.showError(error);
    } finally {
      if (submitButton) submitButton.disabled = !this.foxsell.bundle.isValid;
    }
  }

  async formSubmit(formData) {
    const properties = Object.fromEntries(
      this.getLineAttributes(formData).map(({ key, value }) => [key, value])
    );

    const body = {
      items: [{
        id: formData.get('id'),
        quantity: parseInt(String(formData.get('quantity') ?? '1'), 10),
        properties,
      }],
    };

    const result = await fetch(window.Shopify.routes.root + 'cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (result.ok) {
      window.location.href = window.Shopify.routes.root + 'cart';
      return;
    }

    const data = await result.json();
    if (data.status === 422) {
      throw new Error(this.errorMessages.outOfStock);
    }
    throw new Error(data.message);
  }
}

const SHOW_LABEL = 'Show product information';
const HIDE_LABEL = 'Hide product information';

let openPanel = null;

class FoxSellProductPanel extends HTMLElement {
  connectedCallback() {
    if (this.boundClose) return;
    this.closeButton = this.querySelector('.fs-product-panel-close');
    this.boundClose = () => this.close();
    this.boundKey = (event) => {
      if (event.key !== 'Escape' || !this.classList.contains('is-open')) return;
      event.preventDefault();
      this.close();
    };
    this.closeButton?.addEventListener('click', this.boundClose);
  }

  open(opener) {
    if (this.classList.contains('is-open')) return;
    if (openPanel && openPanel !== this) openPanel.close({ restoreFocus: false, immediate: true });

    this.opener = opener;
    this.anchor = document.createElement('span');
    this.anchor.hidden = true;
    this.before(this.anchor);
    document.body.append(this);
    this.hidden = false;
    this.classList.add('is-open');
    this.setOpener(true);
    openPanel = this;
    document.addEventListener('keydown', this.boundKey);
    syncOverlayChrome();
    requestAnimationFrame(() => {
      this.classList.add('is-visible');
      this.closeButton?.focus({ preventScroll: true });
    });
  }

  close({ restoreFocus = true, immediate = false } = {}) {
    if (!this.classList.contains('is-open') || this.closing) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finish = () => this.finishClose(restoreFocus);
    if (immediate || reduced || !this.classList.contains('is-visible')) {
      finish();
      return;
    }
    this.closing = true;
    this.classList.remove('is-visible');
    const onEnd = (event) => {
      if (event.target !== this || event.propertyName !== 'transform') return;
      this.removeEventListener('transitionend', onEnd);
      finish();
    };
    this.addEventListener('transitionend', onEnd);
    window.setTimeout(() => {
      this.removeEventListener('transitionend', onEnd);
      finish();
    }, 250);
  }

  finishClose(restoreFocus) {
    if (!this.classList.contains('is-open')) return;
    const opener = this.opener;
    this.closing = false;
    this.classList.remove('is-open', 'is-visible');
    this.hidden = true;
    document.removeEventListener('keydown', this.boundKey);
    if (this.anchor?.isConnected) this.anchor.replaceWith(this);
    this.anchor = null;
    this.setOpener(false);
    if (openPanel === this) openPanel = null;
    syncOverlayChrome();
    if (restoreFocus) opener?.focus({ preventScroll: true });
  }

  setOpener(open) {
    if (!this.opener) return;
    this.opener.setAttribute('aria-expanded', String(open));
    this.opener.setAttribute('aria-label', open ? HIDE_LABEL : SHOW_LABEL);
  }
}

const elements = [
  ['fs-mix-match', FoxSellMixMatch],
  ['fs-category-header', FoxSellCategoryHeader],
  ['fs-product-card', FoxSellProductCard],
  ['fs-quantity-buttons', FoxSellQuantityButtons],
  ['fs-variant-radio', FoxSellVariantRadio],
  ['fs-variant-select', FoxSellVariantSelect],
  ['fs-bundle-lines', FoxSellBundleLines],
  ['fs-bundle-progress', FoxSellBundleProgress],
  ['fs-bundle-options', FoxSellBundleOptions],
  ['fs-product-form', FoxSellProductForm],
  ['fs-product-panel', FoxSellProductPanel],
];

for (const [tag, Ctor] of elements) {
  if (!customElements.get(tag)) customElements.define(tag, Ctor);
}
