import { supabase } from '../lib/supabase';
import { ProductItem, StockMovement } from '../types';
import { Database } from '../types/database.types';

function formatDate(dateString?: string): string {
  if (!dateString) return 'Hoje';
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
    productName,
    type: row.type as StockMovement['type'],
    quantity: Number(row.quantity) || 0,
    unitCost: Number(row.unit_cost) || 0,
    reason: row.reason || 'Movimentação de estoque',
    date: formatDate(row.created_at),
    operator: row.operator_name || 'Operador',
  };
}

/**
 * Fetches all real stock products for a tenant from Supabase (no mock/localStorage fallback).
 */
export async function fetchStockProductsFromSupabase(
  tenantId: string,
  _segmentType?: string
): Promise<ProductItem[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('stock_products')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });

  if (error) {
    console.error('Erro ao buscar stock_products no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar produtos do estoque.');
  }

  return (data || []).map(mapDbProductToAppProduct);
}

/**
 * Creates a new product directly in Supabase.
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
    sku: product.sku?.trim() || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
    name: product.name.trim(),
    category: product.category,
    cost_price: Number(product.costPrice) || 0,
    sale_price: Number(product.salePrice) || 0,
    stock_quantity: Number(product.stockQuantity) || 0,
    min_stock_alert: Number(product.minStockAlert) || 5,
    unit: product.unit || 'un',
    supplier: product.supplier?.trim() || null,
  };

  const { data, error } = await supabase
    .from('stock_products')
    .insert(payload)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao cadastrar produto no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível salvar o produto no banco de dados.');
  }

  const createdProduct = mapDbProductToAppProduct(data);

  if (payload.stock_quantity > 0) {
    await supabase.from('stock_movements').insert({
      tenant_id: tenantId,
      product_id: createdProduct.id,
      type: 'ENTRADA',
      quantity: payload.stock_quantity,
      unit_cost: payload.cost_price,
      reason: 'Saldo inicial de estoque ao cadastrar',
      operator_name: 'Cadastro Inicial',
    });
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
  const dbUpdates: Database['public']['Tables']['stock_products']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (updates.sku !== undefined) dbUpdates.sku = updates.sku;
  if (updates.name !== undefined) dbUpdates.name = updates.name.trim();
  if (updates.category !== undefined) dbUpdates.category = updates.category;
  if (updates.costPrice !== undefined) dbUpdates.cost_price = Number(updates.costPrice) || 0;
  if (updates.salePrice !== undefined) dbUpdates.sale_price = Number(updates.salePrice) || 0;
  if (updates.stockQuantity !== undefined) dbUpdates.stock_quantity = Number(updates.stockQuantity) || 0;
  if (updates.minStockAlert !== undefined) dbUpdates.min_stock_alert = Number(updates.minStockAlert) || 5;
  if (updates.unit !== undefined) dbUpdates.unit = updates.unit;
  if (updates.supplier !== undefined) dbUpdates.supplier = updates.supplier || null;

  const { error } = await supabase
    .from('stock_products')
    .update(dbUpdates)
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao atualizar produto no Supabase:', error);
    throw new Error(error.message || 'Não foi possível atualizar o produto no banco de dados.');
  }
}

/**
 * Deletes a stock product from Supabase.
 */
export async function deleteStockProductInSupabase(id: string, tenantId: string): Promise<void> {
  const { error } = await supabase
    .from('stock_products')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao excluir produto no Supabase:', error);
    throw new Error(error.message || 'Não foi possível excluir o produto do banco de dados.');
  }
}

/**
 * Fetches real stock movements from Supabase.
 */
export async function fetchStockMovementsFromSupabase(
  tenantId: string,
  _existingProducts: ProductItem[] = []
): Promise<StockMovement[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('stock_movements')
    .select('*, stock_products(name)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar stock_movements no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar movimentações de estoque.');
  }

  return (data || []).map(mapDbMovementToAppMovement);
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

  if (movError || !movData) {
    console.error('Erro ao registrar movimentação de estoque:', movError);
    throw new Error(movError?.message || 'Não foi possível registrar a movimentação de estoque.');
  }

  const { error: updError } = await supabase
    .from('stock_products')
    .update({
      stock_quantity: newStock,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.productId)
    .eq('tenant_id', tenantId);

  if (updError) {
    console.error('Erro ao atualizar saldo do produto:', updError);
    throw new Error(updError.message || 'Movimentação registrada, mas houve erro ao atualizar o saldo.');
  }

  return mapDbMovementToAppMovement(movData);
}
