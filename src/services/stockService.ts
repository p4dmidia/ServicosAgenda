import { supabase } from '../lib/supabase';
import { ProductItem, StockMovement } from '../types';

export const BARBERSHOP_STOCK_DEFAULT: Array<Omit<ProductItem, 'id' | 'lastRestocked'>> = [
  {
    sku: 'SKU-POM-MAT',
    name: 'Pomada Modeladora Efeito Matte 80g',
    category: 'Pomadas & Ceras',
    costPrice: 22.0,
    salePrice: 65.0,
    stockQuantity: 3,
    minStockAlert: 8,
    unit: 'un',
    supplier: 'Barber Premium Co.',
  },
  {
    sku: 'SKU-SHP-BAR',
    name: 'Shampoo & Balm para Barba 200ml',
    category: 'Home Care',
    costPrice: 28.0,
    salePrice: 75.0,
    stockQuantity: 15,
    minStockAlert: 5,
    unit: 'un',
    supplier: 'Barber Premium Co.',
  },
  {
    sku: 'SKU-OIL-BAR',
    name: 'Óleo Hidratante para Barba 30ml',
    category: 'Home Care',
    costPrice: 18.0,
    salePrice: 55.0,
    stockQuantity: 10,
    minStockAlert: 4,
    unit: 'un',
    supplier: 'Beard Brothers Labs',
  },
  {
    sku: 'SKU-LAM-PLA',
    name: 'Caixa Lâminas de Barbear Platinum (100un)',
    category: 'Insumos Clínicos',
    costPrice: 35.0,
    salePrice: 35.0,
    stockQuantity: 2,
    minStockAlert: 5,
    unit: 'kit',
    supplier: 'Distribuidora Central Barber',
  },
  {
    sku: 'SKU-LOC-POS',
    name: 'Loção Pós-Barba Refrescante Mentolada 150ml',
    category: 'Pomadas & Ceras',
    costPrice: 20.0,
    salePrice: 50.0,
    stockQuantity: 12,
    minStockAlert: 6,
    unit: 'un',
    supplier: 'Barber Premium Co.',
  },
  {
    sku: 'SKU-TOA-DES',
    name: 'Toalhas Descartáveis Barboterapia (50un)',
    category: 'Insumos Clínicos',
    costPrice: 29.0,
    salePrice: 29.0,
    stockQuantity: 4,
    minStockAlert: 6,
    unit: 'kit',
    supplier: 'Higiene & Cia',
  },
];

export const CLINIC_STOCK_DEFAULT: Array<Omit<ProductItem, 'id' | 'lastRestocked'>> = [
  {
    sku: 'SKU-BTX-100',
    name: 'Toxina Botulínica 100U (Frasco)',
    category: 'Insumos Clínicos',
    costPrice: 420.0,
    salePrice: 1100.0,
    stockQuantity: 4,
    minStockAlert: 5,
    unit: 'un',
    supplier: 'Allergan Farmacêutica',
  },
  {
    sku: 'SKU-ACD-HIA',
    name: 'Ácido Hialurônico 1ml Reticulado',
    category: 'Insumos Clínicos',
    costPrice: 280.0,
    salePrice: 850.0,
    stockQuantity: 12,
    minStockAlert: 6,
    unit: 'un',
    supplier: 'Galderma Brasil',
  },
  {
    sku: 'SKU-SER-VITC',
    name: 'Sérum Facial Vitamina C 15% 30ml',
    category: 'Home Care',
    costPrice: 45.0,
    salePrice: 130.0,
    stockQuantity: 2,
    minStockAlert: 6,
    unit: 'un',
    supplier: 'Dermocosméticos Vita',
  },
  {
    sku: 'SKU-LUV-NIT',
    name: 'Caixa Luvas Nitrílicas Pretas Tam M (100un)',
    category: 'Insumos Clínicos',
    costPrice: 38.0,
    salePrice: 38.0,
    stockQuantity: 18,
    minStockAlert: 8,
    unit: 'kit',
    supplier: 'Dental Cremer',
  },
  {
    sku: 'SKU-ANE-TOP',
    name: 'Anestésico Tópico Dermocosmético 30g',
    category: 'Insumos Clínicos',
    costPrice: 65.0,
    salePrice: 65.0,
    stockQuantity: 3,
    minStockAlert: 5,
    unit: 'un',
    supplier: 'Farmácia Magistral',
  },
];

function formatDate(dateString?: string): string {
  if (!dateString) return 'Hoje, 10:00';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const hours = d.getHours().toString().padStart(2, '0');
    const minutes = d.getMinutes().toString().padStart(2, '0');

    if (isToday) {
      return `Hoje, ${hours}:${minutes}`;
    }
    return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${hours}:${minutes}`;
  } catch {
    return dateString;
  }
}

export function mapDbProductToAppProduct(row: any): ProductItem {
  return {
    id: row.id,
    sku: row.sku || '',
    name: row.name || 'Produto sem nome',
    category: row.category || 'Insumos Clínicos',
    costPrice: Number(row.cost_price) || 0,
    salePrice: Number(row.sale_price) || 0,
    stockQuantity: Number(row.stock_quantity) || 0,
    minStockAlert: Number(row.min_stock_alert) || 5,
    unit: (row.unit || 'un') as ProductItem['unit'],
    supplier: row.supplier || undefined,
    lastRestocked: formatDate(row.updated_at || row.created_at),
  };
}

export function mapDbMovementToAppMovement(row: any): StockMovement {
  const productName = row.stock_products?.name || row.product_name || 'Produto';
  return {
    id: row.id,
    productId: row.product_id,
    productName: productName,
    type: row.type as StockMovement['type'],
    quantity: Number(row.quantity) || 0,
    unitCost: Number(row.unit_cost) || 0,
    reason: row.reason || 'Movimentação de estoque',
    date: formatDate(row.created_at),
    operator: row.operator_name || 'Operador',
  };
}

// LocalStorage Helper
function getLocalProducts(tenantId: string): ProductItem[] | null {
  try {
    const data = localStorage.getItem(`saas_stock_products_${tenantId}`);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

function saveLocalProducts(tenantId: string, products: ProductItem[]): void {
  try {
    localStorage.setItem(`saas_stock_products_${tenantId}`, JSON.stringify(products));
  } catch {}
}

function getLocalMovements(tenantId: string): StockMovement[] | null {
  try {
    const data = localStorage.getItem(`saas_stock_movements_${tenantId}`);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

function saveLocalMovements(tenantId: string, movements: StockMovement[]): void {
  try {
    localStorage.setItem(`saas_stock_movements_${tenantId}`, JSON.stringify(movements));
  } catch {}
}

/**
 * Fetches all stock products for a tenant from Supabase.
 */
export async function fetchStockProductsFromSupabase(
  tenantId: string,
  segmentType?: string
): Promise<ProductItem[]> {
  try {
    const { data, error } = await supabase
      .from('stock_products')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('name', { ascending: true });

    if (!error && data && data.length > 0) {
      const prods = data.map(mapDbProductToAppProduct);
      saveLocalProducts(tenantId, prods);
      return prods;
    }

    // If empty in Supabase, try seeding
    if (!error && (!data || data.length === 0)) {
      return await seedInitialTenantStock(tenantId, segmentType);
    }
  } catch (err) {
    console.warn('Supabase query error for stock_products:', err);
  }

  // Fallback to localStorage or defaults
  const local = getLocalProducts(tenantId);
  if (local && local.length > 0) {
    return local;
  }

  const isBarber = segmentType?.toLowerCase().includes('barbearia');
  const defaults = isBarber ? BARBERSHOP_STOCK_DEFAULT : CLINIC_STOCK_DEFAULT;
  const initial = defaults.map((item, index) => ({
    ...item,
    id: `prod-${tenantId}-${index + 1}`,
    lastRestocked: 'Hoje, 09:30',
  }));
  saveLocalProducts(tenantId, initial);
  return initial;
}

/**
 * Seed initial stock products in Supabase for a tenant
 */
export async function seedInitialTenantStock(
  tenantId: string,
  segmentType?: string
): Promise<ProductItem[]> {
  const isBarber = segmentType?.toLowerCase().includes('barbearia');
  const defaults = isBarber ? BARBERSHOP_STOCK_DEFAULT : CLINIC_STOCK_DEFAULT;

  const insertPayload = defaults.map((item) => ({
    tenant_id: tenantId,
    sku: item.sku,
    name: item.name,
    category: item.category,
    cost_price: item.costPrice,
    sale_price: item.salePrice,
    stock_quantity: item.stockQuantity,
    min_stock_alert: item.minStockAlert,
    unit: item.unit,
    supplier: item.supplier || null,
  }));

  try {
    const { data, error } = await supabase
      .from('stock_products')
      .insert(insertPayload)
      .select();

    if (!error && data && data.length > 0) {
      const seeded = data.map(mapDbProductToAppProduct);
      saveLocalProducts(tenantId, seeded);

      // Seed initial movements
      await seedInitialMovements(tenantId, seeded);
      return seeded;
    }
  } catch (err) {
    console.warn('Error inserting seed products in Supabase:', err);
  }

  const fallback = defaults.map((item, index) => ({
    ...item,
    id: `seed-prod-${index + 1}`,
    lastRestocked: 'Hoje, 09:30',
  }));
  saveLocalProducts(tenantId, fallback);
  await seedInitialMovements(tenantId, fallback);
  return fallback;
}

/**
 * Helper to generate initial baseline stock movements
 */
async function seedInitialMovements(tenantId: string, products: ProductItem[]): Promise<StockMovement[]> {
  if (!products || products.length === 0) return [];
  const p1 = products[0];
  const p2 = products[1] || products[0];
  const p3 = products[2] || products[0];

  const initialMoves: StockMovement[] = [
    {
      id: `mov-${Date.now()}-1`,
      productId: p1.id,
      productName: p1.name,
      type: 'SAIDA_USO_INTERNO',
      quantity: 1,
      unitCost: p1.costPrice,
      reason: 'Uso no atendimento de rotina',
      date: 'Hoje, 10:20',
      operator: 'Barbeiro / Especialista',
    },
    {
      id: `mov-${Date.now()}-2`,
      productId: p2.id,
      productName: p2.name,
      type: 'SAIDA_VENDA',
      quantity: 1,
      unitCost: p2.costPrice,
      reason: 'Venda direta no balcão',
      date: 'Ontem, 17:30',
      operator: 'Balcão Recepção',
    },
    {
      id: `mov-${Date.now()}-3`,
      productId: p3.id,
      productName: p3.name,
      type: 'ENTRADA',
      quantity: 5,
      unitCost: p3.costPrice,
      reason: 'Reposição de estoque semanal (NF-e)',
      date: 'Esta semana',
      operator: 'Gerência Operacional',
    },
  ];

  try {
    const dbPayload = initialMoves.map((m) => ({
      tenant_id: tenantId,
      product_id: m.productId.startsWith('prod-') || m.productId.startsWith('seed-') ? products[0].id : m.productId,
      type: m.type,
      quantity: m.quantity,
      unit_cost: m.unitCost,
      reason: m.reason,
      operator_name: m.operator,
    }));
    await supabase.from('stock_movements').insert(dbPayload);
  } catch {}

  saveLocalMovements(tenantId, initialMoves);
  return initialMoves;
}

/**
 * Creates a new product in Supabase and local cache.
 */
export async function createStockProductInSupabase(
  tenantId: string,
  product: {
    sku?: string;
    name: string;
    category: string;
    costPrice: number;
    salePrice: number;
    stockQuantity: number;
    minStockAlert: number;
    unit: string;
    supplier?: string;
  }
): Promise<ProductItem> {
  const payload = {
    tenant_id: tenantId,
    sku: product.sku || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
    name: product.name,
    category: product.category,
    cost_price: product.costPrice,
    sale_price: product.salePrice,
    stock_quantity: product.stockQuantity,
    min_stock_alert: product.minStockAlert,
    unit: product.unit,
    supplier: product.supplier || null,
  };

  let createdProduct: ProductItem;

  try {
    const { data, error } = await supabase
      .from('stock_products')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      createdProduct = mapDbProductToAppProduct(data);
    } else {
      throw error || new Error('Falha ao inserir no banco');
    }
  } catch (err) {
    console.warn('Usando fallback local para criação do produto:', err);
    createdProduct = {
      id: `prod-${Date.now()}`,
      sku: payload.sku,
      name: payload.name,
      category: payload.category as any,
      costPrice: payload.cost_price,
      salePrice: payload.sale_price,
      stockQuantity: payload.stock_quantity,
      minStockAlert: payload.min_stock_alert,
      unit: payload.unit as any,
      supplier: payload.supplier || undefined,
      lastRestocked: 'Hoje, Agora',
    };
  }

  // Update local storage cache
  const local = getLocalProducts(tenantId) || [];
  saveLocalProducts(tenantId, [createdProduct, ...local]);

  // If initial stock quantity > 0, register initial entry movement
  if (product.stockQuantity > 0) {
    try {
      await recordStockMovementInSupabase(tenantId, {
        productId: createdProduct.id,
        productName: createdProduct.name,
        type: 'ENTRADA',
        quantity: product.stockQuantity,
        unitCost: product.costPrice,
        reason: 'Saldo inicial de estoque ao cadastrar',
        operatorName: 'Cadastro Inicial',
        currentStock: 0,
      });
    } catch {}
  }

  return createdProduct;
}

/**
 * Updates an existing stock product in Supabase.
 */
export async function updateStockProductInSupabase(
  id: string,
  tenantId: string,
  updates: Partial<ProductItem>
): Promise<void> {
  const dbUpdates: any = {
    updated_at: new Date().toISOString(),
  };

  if (updates.sku !== undefined) dbUpdates.sku = updates.sku;
  if (updates.name !== undefined) dbUpdates.name = updates.name;
  if (updates.category !== undefined) dbUpdates.category = updates.category;
  if (updates.costPrice !== undefined) dbUpdates.cost_price = updates.costPrice;
  if (updates.salePrice !== undefined) dbUpdates.sale_price = updates.salePrice;
  if (updates.stockQuantity !== undefined) dbUpdates.stock_quantity = updates.stockQuantity;
  if (updates.minStockAlert !== undefined) dbUpdates.min_stock_alert = updates.minStockAlert;
  if (updates.unit !== undefined) dbUpdates.unit = updates.unit;
  if (updates.supplier !== undefined) dbUpdates.supplier = updates.supplier;

  try {
    await supabase.from('stock_products').update(dbUpdates).eq('id', id);
  } catch (err) {
    console.warn('Erro ao atualizar produto no Supabase:', err);
  }

  // Update local cache
  const local = getLocalProducts(tenantId) || [];
  const updated = local.map((p) => (p.id === id ? { ...p, ...updates } : p));
  saveLocalProducts(tenantId, updated);
}

/**
 * Deletes a stock product from Supabase and local cache.
 */
export async function deleteStockProductInSupabase(id: string, tenantId: string): Promise<void> {
  try {
    await supabase.from('stock_products').delete().eq('id', id);
  } catch (err) {
    console.warn('Erro ao deletar produto no Supabase:', err);
  }

  const local = getLocalProducts(tenantId) || [];
  saveLocalProducts(tenantId, local.filter((p) => p.id !== id));
}

/**
 * Fetches stock movements from Supabase.
 */
export async function fetchStockMovementsFromSupabase(
  tenantId: string,
  existingProducts: ProductItem[] = []
): Promise<StockMovement[]> {
  try {
    const { data, error } = await supabase
      .from('stock_movements')
      .select('*, stock_products(name)')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (!error && data && data.length > 0) {
      const movs = data.map(mapDbMovementToAppMovement);
      saveLocalMovements(tenantId, movs);
      return movs;
    }
  } catch (err) {
    console.warn('Supabase movements fetch error:', err);
  }

  // Check local cache
  const local = getLocalMovements(tenantId);
  if (local && local.length > 0) {
    return local;
  }

  // Auto-seed movements if empty
  if (existingProducts.length > 0) {
    return await seedInitialMovements(tenantId, existingProducts);
  }

  return [];
}

/**
 * Records a stock movement and updates the product stock quantity in Supabase.
 */
export async function recordStockMovementInSupabase(
  tenantId: string,
  params: {
    productId: string;
    productName: string;
    type: StockMovement['type'];
    quantity: number;
    unitCost: number;
    reason: string;
    operatorName: string;
    currentStock: number;
  }
): Promise<StockMovement> {
  const isExit = params.type.startsWith('SAIDA');
  const delta = isExit ? -params.quantity : params.quantity;
  const newStock = Math.max(0, params.currentStock + delta);

  let newMovement: StockMovement;

  try {
    const { data: movData, error: movError } = await supabase
      .from('stock_movements')
      .insert({
        tenant_id: tenantId,
        product_id: params.productId,
        type: params.type,
        quantity: params.quantity,
        unit_cost: params.unitCost,
        reason: params.reason || (isExit ? 'Saída de estoque' : 'Entrada de estoque'),
        operator_name: params.operatorName || 'Operador',
      })
      .select('*, stock_products(name)')
      .single();

    if (!movError && movData) {
      newMovement = mapDbMovementToAppMovement(movData);
    } else {
      throw movError || new Error('Erro ao registrar');
    }

    await supabase
      .from('stock_products')
      .update({
        stock_quantity: newStock,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.productId);
  } catch (err) {
    console.warn('Usando fallback local para movimentação de estoque:', err);
    newMovement = {
      id: `mov-${Date.now()}`,
      productId: params.productId,
      productName: params.productName,
      type: params.type,
      quantity: params.quantity,
      unitCost: params.unitCost,
      reason: params.reason || (isExit ? 'Saída de estoque' : 'Entrada de reposição'),
      date: 'Agora',
      operator: params.operatorName || 'Operador',
    };
  }

  // Update local storage caches
  const localMovs = getLocalMovements(tenantId) || [];
  saveLocalMovements(tenantId, [newMovement, ...localMovs]);

  const localProds = getLocalProducts(tenantId) || [];
  const updatedProds = localProds.map((p) =>
    p.id === params.productId ? { ...p, stockQuantity: newStock, lastRestocked: 'Hoje, Agora' } : p
  );
  saveLocalProducts(tenantId, updatedProds);

  return newMovement;
}
