import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useTenant } from '../context/TenantContext';
import { ProductItem, StockMovement, ServiceItem, Professional, Appointment } from '../types';
import {
  fetchStockProductsFromSupabase,
  fetchStockMovementsFromSupabase,
  createStockProductInSupabase,
  updateStockProductInSupabase,
  deleteStockProductInSupabase,
  recordStockMovementInSupabase,
} from '../services/stockService';

interface EstoqueViewProps {
  services?: ServiceItem[];
  professionals?: Professional[];
  appointments?: Appointment[];
  onTriggerToast: (msg: string) => void;
}

export const EstoqueView: React.FC<EstoqueViewProps> = ({
  services = [],
  professionals = [],
  appointments = [],
  onTriggerToast,
}) => {
  const { activeTenant } = useTenant();
  const [activeTab, setActiveTab] = useState<'produtos' | 'movimentacoes'>('produtos');
  const [filterCategory, setFilterCategory] = useState<string>('todas');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [movementFilterType, setMovementFilterType] = useState<string>('todas');

  // Estados de dados reais do banco
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Modais
  const [isNewProductModalOpen, setIsNewProductModalOpen] = useState(false);
  const [isEditProductModalOpen, setIsEditProductModalOpen] = useState(false);
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const [selectedProductForMov, setSelectedProductForMov] = useState<ProductItem | null>(null);
  const [productToEdit, setProductToEdit] = useState<ProductItem | null>(null);
  const [productToDelete, setProductToDelete] = useState<ProductItem | null>(null);

  // Form Novo Produto
  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<ProductItem['category']>('Insumos Clínicos');
  const [formCost, setFormCost] = useState('');
  const [formSale, setFormSale] = useState('');
  const [formStock, setFormStock] = useState('');
  const [formMinStock, setFormMinStock] = useState('5');
  const [formUnit, setFormUnit] = useState<'un' | 'ml' | 'g' | 'kit'>('un');
  const [formSupplier, setFormSupplier] = useState('');

  // Form Movimentação
  const [movType, setMovType] = useState<StockMovement['type']>('ENTRADA');
  const [movQty, setMovQty] = useState('1');
  const [movReason, setMovReason] = useState('Compra de reposição / estoque');
  const [movOperator, setMovOperator] = useState('');

  // Carregar dados reais do Supabase
  const loadStockData = useCallback(async () => {
    if (!activeTenant?.id) return;
    setIsLoading(true);
    try {
      const prodsData = await fetchStockProductsFromSupabase(activeTenant.id, activeTenant.type);
      setProducts(prodsData);
      
      const movsData = await fetchStockMovementsFromSupabase(activeTenant.id, prodsData);
      setMovements(movsData);
    } catch (err: any) {
      console.error('Erro ao carregar estoque do Supabase:', err);
      onTriggerToast('Erro ao sincronizar estoque com o banco de dados.');
    } finally {
      setIsLoading(false);
    }
  }, [activeTenant?.id, activeTenant?.type, onTriggerToast]);

  useEffect(() => {
    loadStockData();
  }, [loadStockData]);

  // Atualiza operador padrão caso a lista de profissionais mude
  useEffect(() => {
    if (professionals.length > 0 && !movOperator) {
      setMovOperator(professionals[0].name);
    }
  }, [professionals, movOperator]);

  // Cálculos de KPIs
  const totalCostValue = useMemo(() => {
    return products.reduce((acc, p) => acc + (p.costPrice || 0) * (p.stockQuantity || 0), 0);
  }, [products]);

  const totalSaleValue = useMemo(() => {
    return products.reduce((acc, p) => acc + (p.salePrice || 0) * (p.stockQuantity || 0), 0);
  }, [products]);

  const lowStockProducts = useMemo(() => {
    return products.filter((p) => p.stockQuantity <= p.minStockAlert);
  }, [products]);

  const theoreticalMargin = totalSaleValue > 0
    ? Math.round(((totalSaleValue - totalCostValue) / totalSaleValue) * 100)
    : 0;

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (p.supplier && p.supplier.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesCategory =
        filterCategory === 'todas' || p.category.toLowerCase() === filterCategory.toLowerCase();
      const matchesLowStock = !onlyLowStock || p.stockQuantity <= p.minStockAlert;

      return matchesSearch && matchesCategory && matchesLowStock;
    });
  }, [products, searchTerm, filterCategory, onlyLowStock]);

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const matchesType =
        movementFilterType === 'todas' ||
        (movementFilterType === 'entradas' && m.type === 'ENTRADA') ||
        (movementFilterType === 'saidas' && m.type.startsWith('SAIDA')) ||
        (movementFilterType === 'ajustes' && m.type.includes('AJUSTE'));
      
      const matchesSearch =
        m.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.reason.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.operator.toLowerCase().includes(searchTerm.toLowerCase());

      return matchesType && matchesSearch;
    });
  }, [movements, movementFilterType, searchTerm]);

  // CRIAR PRODUTO NO SUPABASE
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName || !formCost || !formSale) {
      onTriggerToast('Preencha os campos obrigatórios do produto.');
      return;
    }

    if (!activeTenant?.id) return;
    setIsSubmitting(true);
    try {
      const createdProd = await createStockProductInSupabase(activeTenant.id, {
        sku: formSku || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
        name: formName,
        category: formCategory,
        costPrice: parseFloat(formCost) || 0,
        salePrice: parseFloat(formSale) || 0,
        stockQuantity: parseInt(formStock, 10) || 0,
        minStockAlert: parseInt(formMinStock, 10) || 5,
        unit: formUnit,
        supplier: formSupplier || undefined,
      });

      setProducts((prev) => [createdProd, ...prev]);
      setIsNewProductModalOpen(false);
      setFormSku('');
      setFormName('');
      setFormCost('');
      setFormSale('');
      setFormStock('');
      setFormSupplier('');
      onTriggerToast(`Produto "${createdProd.name}" salvo com sucesso no banco de dados!`);
      
      // Recarrega movimentações
      const updatedMovs = await fetchStockMovementsFromSupabase(activeTenant.id);
      setMovements(updatedMovs);
    } catch (err: any) {
      console.error('Erro ao salvar produto no Supabase:', err);
      onTriggerToast('Falha ao salvar produto no banco de dados.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // EDITAR PRODUTO NO SUPABASE
  const handleOpenEditModal = (p: ProductItem) => {
    setProductToEdit(p);
    setFormSku(p.sku);
    setFormName(p.name);
    setFormCategory(p.category);
    setFormCost(p.costPrice.toString());
    setFormSale(p.salePrice.toString());
    setFormStock(p.stockQuantity.toString());
    setFormMinStock(p.minStockAlert.toString());
    setFormUnit(p.unit);
    setFormSupplier(p.supplier || '');
    setIsEditProductModalOpen(true);
  };

  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productToEdit || !activeTenant?.id) return;

    setIsSubmitting(true);
    try {
      const updates = {
        sku: formSku,
        name: formName,
        category: formCategory,
        costPrice: parseFloat(formCost) || 0,
        salePrice: parseFloat(formSale) || 0,
        stockQuantity: parseInt(formStock, 10) || 0,
        minStockAlert: parseInt(formMinStock, 10) || 5,
        unit: formUnit,
        supplier: formSupplier || '',
      };

      await updateStockProductInSupabase(productToEdit.id, activeTenant.id, updates);

      setProducts((prev) =>
        prev.map((p) => (p.id === productToEdit.id ? { ...p, ...updates } : p))
      );
      setIsEditProductModalOpen(false);
      setProductToEdit(null);
      onTriggerToast(`Produto "${updates.name}" atualizado no banco de dados!`);
    } catch (err) {
      console.error('Erro ao atualizar produto no Supabase:', err);
      onTriggerToast('Erro ao atualizar produto no banco.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // EXCLUIR PRODUTO NO SUPABASE
  const handleConfirmDelete = async () => {
    if (!productToDelete || !activeTenant?.id) return;
    setIsSubmitting(true);
    try {
      await deleteStockProductInSupabase(productToDelete.id, activeTenant.id);
      setProducts((prev) => prev.filter((p) => p.id !== productToDelete.id));
      setIsDeleteModalOpen(false);
      onTriggerToast(`Produto "${productToDelete.name}" removido do banco de dados.`);
      setProductToDelete(null);
    } catch (err) {
      console.error('Erro ao excluir produto no Supabase:', err);
      onTriggerToast('Erro ao excluir produto do banco.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // REGISTRAR MOVIMENTAÇÃO DE ESTOQUE NO SUPABASE
  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductForMov || !activeTenant?.id) return;

    const qty = parseInt(movQty, 10) || 0;
    if (qty <= 0) {
      onTriggerToast('A quantidade deve ser maior que zero!');
      return;
    }

    const isExit = movType.startsWith('SAIDA');
    if (isExit && qty > selectedProductForMov.stockQuantity) {
      onTriggerToast('A quantidade solicitada excede o estoque disponível!');
      return;
    }

    setIsSubmitting(true);
    try {
      const recordedMovement = await recordStockMovementInSupabase(activeTenant.id, {
        productId: selectedProductForMov.id,
        productName: selectedProductForMov.name,
        type: movType,
        quantity: qty,
        unitCost: selectedProductForMov.costPrice,
        reason: movReason || (isExit ? 'Saída de estoque' : 'Entrada de reposição'),
        operatorName: movOperator || (professionals[0]?.name || 'Operador da Loja'),
        currentStock: selectedProductForMov.stockQuantity,
      });

      // Atualiza estado local
      const delta = isExit ? -qty : qty;
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id === selectedProductForMov.id) {
            return {
              ...p,
              stockQuantity: Math.max(0, p.stockQuantity + delta),
              lastRestocked: 'Hoje, Agora',
            };
          }
          return p;
        })
      );

      setMovements((prev) => [recordedMovement, ...prev]);
      setIsMovementModalOpen(false);
      onTriggerToast(
        `${isExit ? 'Saída' : 'Entrada'} de ${qty} ${selectedProductForMov.unit} de "${selectedProductForMov.name}" gravada no banco!`
      );
    } catch (err) {
      console.error('Erro ao registrar movimentação no Supabase:', err);
      onTriggerToast('Erro ao salvar movimentação no banco de dados.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Movimentação Rápida (+1 ou -1)
  const handleQuickAdjust = async (product: ProductItem, delta: number, reasonText: string) => {
    if (!activeTenant?.id) return;
    const isExit = delta < 0;
    const qty = Math.abs(delta);

    if (isExit && product.stockQuantity < qty) {
      onTriggerToast('Estoque insuficiente para saída!');
      return;
    }

    try {
      const type: StockMovement['type'] = isExit ? 'SAIDA_USO_INTERNO' : 'ENTRADA';
      const recorded = await recordStockMovementInSupabase(activeTenant.id, {
        productId: product.id,
        productName: product.name,
        type,
        quantity: qty,
        unitCost: product.costPrice,
        reason: reasonText,
        operatorName: professionals[0]?.name || 'Operador',
        currentStock: product.stockQuantity,
      });

      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, stockQuantity: Math.max(0, p.stockQuantity + delta), lastRestocked: 'Hoje, Agora' } : p))
      );
      setMovements((prev) => [recorded, ...prev]);
      onTriggerToast(`${delta > 0 ? '+1 Entrada' : '-1 Saída'} em "${product.name}" registrada!`);
    } catch {
      onTriggerToast('Erro ao salvar ajuste rápido.');
    }
  };

  // Exportar CSV
  const handleExportCSV = () => {
    if (products.length === 0) {
      onTriggerToast('Nenhum dado para exportar.');
      return;
    }

    const headers = ['Produto', 'SKU', 'Categoria', 'Estoque Atual', 'Estoque Minimo', 'Custo Unitario (R$)', 'Preco Venda (R$)', 'Fornecedor'];
    const rows = products.map((p) => [
      `"${p.name.replace(/"/g, '""')}"`,
      `"${p.sku}"`,
      `"${p.category}"`,
      p.stockQuantity,
      p.minStockAlert,
      p.costPrice.toFixed(2),
      p.salePrice.toFixed(2),
      `"${(p.supplier || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `relatorio_estoque_${activeTenant?.slug || 'loja'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onTriggerToast('Relatório de estoque exportado com sucesso!');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="material-symbols-outlined text-[#7c3aed] text-2xl">inventory_2</span>
            <h1 className="text-xl font-bold text-[#131b2e]">Controle de Estoque & Insumos</h1>
            
            {lowStockProducts.length > 0 && (
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 flex items-center gap-1">
                <span className="material-symbols-outlined text-[0.875rem]">warning</span>
                {lowStockProducts.length} itens no limite
              </span>
            )}

            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Banco de Dados Ativo
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#4a4455] mt-1">
            Gestão de produtos para venda e insumos de procedimentos em <b>{activeTenant?.name || 'Sua Empresa'}</b>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadStockData}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#4a4455] hover:bg-[#f8f9fa] hover:text-[#131b2e] transition-all disabled:opacity-50"
            title="Recarregar dados do banco"
            type="button"
          >
            <span className={`material-symbols-outlined text-[1.125rem] ${isLoading ? 'animate-spin text-[#7c3aed]' : ''}`}>
              refresh
            </span>
            <span className="hidden sm:inline">Sincronizar</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#4a4455] hover:bg-[#f8f9fa] hover:text-[#131b2e] transition-all"
            title="Exportar dados em formato CSV"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem]">download</span>
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>

          <button
            onClick={() => {
              if (products.length > 0) {
                setSelectedProductForMov(products[0]);
                setIsMovementModalOpen(true);
              } else {
                onTriggerToast('Cadastre produtos primeiro para movimentar estoque.');
              }
            }}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#eaedff] text-xs sm:text-sm font-semibold text-[#131b2e] hover:bg-[#f8f9fa] transition-all"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem]">swap_vert</span>
            Movimentar Estoque
          </button>
          
          <button
            onClick={() => {
              setFormSku('');
              setFormName('');
              setFormCost('');
              setFormSale('');
              setFormStock('');
              setFormMinStock('5');
              setFormSupplier('');
              setIsNewProductModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-semibold hover:bg-[#6b2fd8] transition-all shadow-sm"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem]">add</span>
            Novo Produto
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Patrimônio em Estoque</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">inventory</span>
            </div>
          </div>
          <p className="text-2xl font-black text-[#131b2e] mt-2">
            R$ {totalCostValue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[0.6875rem] text-[#7b7487] font-medium mt-1 block">
            Avaliado a preço de custo de compra
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Potencial de Venda</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">point_of_sale</span>
            </div>
          </div>
          <p className="text-2xl font-black text-[#131b2e] mt-2">
            R$ {totalSaleValue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[0.6875rem] text-emerald-700 font-medium mt-1 block">
            Valor bruto se liquidado no balcão
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Margem Teórica</span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-[#7c3aed] flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">percent</span>
            </div>
          </div>
          <p className="text-2xl font-black text-[#7c3aed] mt-2">
            {theoreticalMargin}%
          </p>
          <span className="text-[0.6875rem] text-[#7c3aed] font-medium mt-1 block">
            Markup médio sobre mercadorias
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Alertas de Reposição</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">notification_important</span>
            </div>
          </div>
          <p
            className={`text-2xl font-black mt-2 ${
              lowStockProducts.length > 0 ? 'text-amber-600' : 'text-emerald-600'
            }`}
          >
            {lowStockProducts.length} itens
          </p>
          <span className="text-[0.6875rem] text-amber-700 font-medium mt-1 block">
            Abaixo do estoque mínimo estipulado
          </span>
        </div>
      </div>

      {/* Tabs Menu */}
      <div className="flex border-b border-[#e2e8f0] gap-4">
        <button
          onClick={() => setActiveTab('produtos')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'produtos'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
          type="button"
        >
          <span className="material-symbols-outlined text-[1.125rem]">category</span>
          Produtos & Insumos ({products.length})
        </button>

        <button
          onClick={() => setActiveTab('movimentacoes')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'movimentacoes'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
          type="button"
        >
          <span className="material-symbols-outlined text-[1.125rem]">history</span>
          Histórico de Movimentações ({movements.length})
        </button>
      </div>

      {/* TAB 1: LISTA DE PRODUTOS */}
      {activeTab === 'produtos' && (
        <div className="bg-white rounded-2xl border border-[#eaedff] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#eaedff] flex flex-col sm:flex-row justify-between items-center gap-3">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <span className="material-symbols-outlined absolute left-3 top-2.5 text-[#7b7487] text-[1.125rem]">
                  search
                </span>
                <input
                  type="text"
                  placeholder="Buscar por nome, SKU ou fornecedor..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#eaedff] text-xs font-medium focus:outline-none focus:border-[#7c3aed]"
              >
                <option value="todas">Todas Categorias</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                {!categories.includes('Insumos Clínicos') && <option value="Insumos Clínicos">Insumos Clínicos</option>}
                {!categories.includes('Home Care') && <option value="Home Care">Home Care</option>}
                {!categories.includes('Pomadas & Ceras') && <option value="Pomadas & Ceras">Pomadas & Ceras</option>}
              </select>

              <button
                onClick={() => setOnlyLowStock(!onlyLowStock)}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  onlyLowStock
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-[#f8f9fa] text-[#7b7487] hover:bg-[#eaedff]'
                }`}
                type="button"
              >
                <span className="material-symbols-outlined text-[1rem]">warning</span>
                Abaixo do Mínimo
              </button>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-[#7b7487]">
                Mostrando <b>{filteredProducts.length}</b> de <b>{products.length}</b> itens
              </span>
            </div>
          </div>

          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-center">
              <div className="w-10 h-10 border-4 border-[#7c3aed] border-t-transparent rounded-full animate-spin mb-3"></div>
              <p className="font-bold text-[#131b2e] text-sm">Carregando dados do banco de dados...</p>
              <p className="text-xs text-[#7b7487] mt-1">Conectando ao Supabase em tempo real</p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-14 flex flex-col items-center justify-center text-center">
              <span className="material-symbols-outlined text-5xl text-[#7c3aed] mb-3">inventory_2</span>
              <p className="font-bold text-[#131b2e] text-base">Nenhum produto encontrado no estoque</p>
              <p className="text-xs text-[#7b7487] mt-1 max-w-md">
                {searchTerm || filterCategory !== 'todas' || onlyLowStock
                  ? 'Tente ajustar os filtros ou o termo de busca pesquisado.'
                  : 'Cadastre seu primeiro produto ou insumo para controle automatizado de entradas, saídas e custos.'}
              </p>
              <button
                onClick={() => setIsNewProductModalOpen(true)}
                className="mt-4 px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-all shadow-sm flex items-center gap-1.5"
                type="button"
              >
                <span className="material-symbols-outlined text-[1.125rem]">add</span>
                Cadastrar Primeiro Produto
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#f8f9fa] border-b border-[#eaedff] text-[0.6875rem] font-bold text-[#7b7487] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Produto & Código</th>
                    <th className="py-3.5 px-4">Categoria</th>
                    <th className="py-3.5 px-4">Estoque Atual</th>
                    <th className="py-3.5 px-4">Custo Unitário</th>
                    <th className="py-3.5 px-4">Preço de Venda</th>
                    <th className="py-3.5 px-4">Fornecedor</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eaedff] text-xs">
                  {filteredProducts.map((p) => {
                    const isZeroStock = p.stockQuantity <= 0;
                    const isLowStock = p.stockQuantity <= p.minStockAlert;
                    return (
                      <tr key={p.id} className="hover:bg-[#fcfdff] transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-bold text-[#131b2e]">{p.name}</p>
                          <span className="text-[0.6875rem] font-mono text-[#7b7487]">{p.sku || 'Sem SKU'}</span>
                        </td>

                        <td className="py-3 px-4">
                          <span className="px-2.5 py-0.5 rounded-full text-[0.6875rem] font-semibold bg-[#f2f3ff] text-[#7c3aed]">
                            {p.category}
                          </span>
                        </td>

                        <td className="py-3 px-4 font-bold">
                          <div className="flex items-center gap-2">
                            <span
                              className={
                                isZeroStock
                                  ? 'text-rose-600 font-extrabold flex items-center gap-1'
                                  : isLowStock
                                  ? 'text-amber-600 font-extrabold flex items-center gap-1'
                                  : 'text-[#131b2e]'
                              }
                            >
                              {(isZeroStock || isLowStock) && (
                                <span className="material-symbols-outlined text-[0.875rem]">
                                  {isZeroStock ? 'error' : 'warning'}
                                </span>
                              )}
                              {p.stockQuantity} {p.unit}
                            </span>

                            {/* Botões de ajuste rápido */}
                            <div className="flex items-center gap-0.5 bg-[#f2f3ff] rounded-md p-0.5">
                              <button
                                onClick={() => handleQuickAdjust(p, -1, 'Uso rápido em atendimento')}
                                disabled={p.stockQuantity <= 0}
                                title="Saída rápida de 1 unidade"
                                className="w-5 h-5 flex items-center justify-center rounded text-[0.75rem] font-bold text-[#7c3aed] hover:bg-white disabled:opacity-30"
                                type="button"
                              >
                                -
                              </button>
                              <button
                                onClick={() => handleQuickAdjust(p, 1, 'Entrada rápida de reposição')}
                                title="Entrada rápida de 1 unidade"
                                className="w-5 h-5 flex items-center justify-center rounded text-[0.75rem] font-bold text-[#7c3aed] hover:bg-white"
                                type="button"
                              >
                                +
                              </button>
                            </div>
                          </div>
                          <span className="text-[0.6875rem] text-[#7b7487] font-normal block">
                            (mín: {p.minStockAlert})
                          </span>
                        </td>

                        <td className="py-3 px-4 text-[#4a4455]">
                          R$ {p.costPrice.toFixed(2)}
                        </td>

                        <td className="py-3 px-4 font-bold text-[#131b2e]">
                          R$ {p.salePrice.toFixed(2)}
                        </td>

                        <td className="py-3 px-4 text-[#7b7487]">
                          {p.supplier || '-'}
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold ${
                              isZeroStock
                                ? 'bg-rose-100 text-rose-900 border border-rose-200'
                                : isLowStock
                                ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {isZeroStock ? 'Esgotado' : isLowStock ? 'Repor Estoque' : 'Regular'}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedProductForMov(p);
                                setIsMovementModalOpen(true);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#f2f3ff] text-[#7c3aed] font-bold text-[0.6875rem] hover:bg-[#7c3aed] hover:text-white transition-all shadow-sm"
                              title="Registrar entrada ou saída deste item"
                              type="button"
                            >
                              Movimentar
                            </button>

                            <button
                              onClick={() => handleOpenEditModal(p)}
                              className="p-1 rounded-lg text-[#7b7487] hover:text-[#7c3aed] hover:bg-[#f2f3ff] transition-all"
                              title="Editar Produto"
                              type="button"
                            >
                              <span className="material-symbols-outlined text-[1.125rem]">edit</span>
                            </button>

                            <button
                              onClick={() => {
                                setProductToDelete(p);
                                setIsDeleteModalOpen(true);
                              }}
                              className="p-1 rounded-lg text-[#7b7487] hover:text-rose-600 hover:bg-rose-50 transition-all"
                              title="Excluir Produto"
                              type="button"
                            >
                              <span className="material-symbols-outlined text-[1.125rem]">delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HISTÓRICO DE MOVIMENTAÇÕES */}
      {activeTab === 'movimentacoes' && (
        <div className="bg-white rounded-2xl border border-[#eaedff] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#eaedff] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#131b2e]">Registro de Entradas, Saídas e Ajustes</h3>
              <p className="text-xs text-[#7b7487] mt-0.5">Auditado com operador, motivo e data em tempo real</p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={movementFilterType}
                onChange={(e) => setMovementFilterType(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[#eaedff] text-xs font-semibold focus:outline-none focus:border-[#7c3aed]"
              >
                <option value="todas">Todos os Tipos</option>
                <option value="entradas">Apenas Entradas</option>
                <option value="saidas">Apenas Saídas</option>
                <option value="ajustes">Ajustes de Balanço</option>
              </select>

              <button
                onClick={loadStockData}
                className="px-3 py-1.5 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#4a4455] hover:bg-[#f8f9fa] flex items-center gap-1"
                type="button"
              >
                <span className="material-symbols-outlined text-[1rem]">refresh</span>
                Atualizar
              </button>
            </div>
          </div>

          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-center">
              <div className="w-10 h-10 border-4 border-[#7c3aed] border-t-transparent rounded-full animate-spin mb-3"></div>
              <p className="font-bold text-[#131b2e] text-sm">Carregando movimentações do banco de dados...</p>
            </div>
          ) : filteredMovements.length === 0 ? (
            <div className="py-14 flex flex-col items-center justify-center text-center">
              <span className="material-symbols-outlined text-5xl text-[#7c3aed] mb-2">history</span>
              <p className="font-bold text-[#131b2e] text-sm">Nenhuma movimentação encontrada</p>
              <p className="text-xs text-[#7b7487] mt-1">
                Realize uma entrada ou saída de mercadorias para visualizar o log auditado.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#eaedff]">
              {filteredMovements.map((mov) => {
                const isExit = mov.type.startsWith('SAIDA');
                return (
                  <div key={mov.id} className="p-4 flex items-center justify-between hover:bg-[#fcfdff] transition-colors text-xs">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold ${
                          isExit
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-emerald-50 text-emerald-600'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[1.125rem]">
                          {isExit ? 'arrow_outward' : 'arrow_downward'}
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-[#131b2e]">{mov.productName}</p>
                          <span
                            className={`text-[0.625rem] px-2 py-0.5 rounded-full font-bold uppercase ${
                              isExit
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {mov.type.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-[0.6875rem] text-[#7b7487] mt-0.5">
                          {mov.reason} • Responsável: <b>{mov.operator}</b>
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p
                        className={`font-black text-sm ${
                          isExit ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {isExit ? '-' : '+'} {mov.quantity} un
                      </p>
                      <span className="text-[0.6875rem] text-[#7b7487]">{mov.date}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL NOVO PRODUTO */}
      {isNewProductModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-[#eaedff] flex items-center justify-between bg-[#f8f9fa]">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#7c3aed]">add_box</span>
                <h3 className="font-bold text-base text-[#131b2e]">Cadastrar Produto no Banco</h3>
              </div>
              <button
                onClick={() => setIsNewProductModalOpen(false)}
                className="text-[#7b7487] hover:text-[#131b2e] p-1"
                type="button"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#131b2e] mb-1">Nome do Produto / Insumo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Pomada Modeladora Efeito Matte"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Código SKU</label>
                  <input
                    type="text"
                    placeholder="Ex: SKU-POM-01"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] uppercase font-mono focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Categoria</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  >
                    <option value="Insumos Clínicos">Insumos Clínicos</option>
                    <option value="Home Care">Home Care</option>
                    <option value="Pomadas & Ceras">Pomadas & Ceras</option>
                    <option value="Tratamentos">Tratamentos</option>
                    <option value="Acessórios">Acessórios</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Custo de Compra (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="25.00"
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] font-bold focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Preço de Venda (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="60.00"
                    value={formSale}
                    onChange={(e) => setFormSale(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] font-bold focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Qtd Inicial</label>
                  <input
                    type="number"
                    min="0"
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    placeholder="10"
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Estoque Mín.</label>
                  <input
                    type="number"
                    min="0"
                    value={formMinStock}
                    onChange={(e) => setFormMinStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Unidade</label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  >
                    <option value="un">un</option>
                    <option value="kit">kit</option>
                    <option value="ml">ml</option>
                    <option value="g">g</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#131b2e] mb-1">Fornecedor / Distribuidor</label>
                <input
                  type="text"
                  placeholder="Ex: Barber Premium Co. / Distribuidora Oficial"
                  value={formSupplier}
                  onChange={(e) => setFormSupplier(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsNewProductModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-[#eaedff] font-semibold text-[#7b7487] hover:bg-[#f8f9fa]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#7c3aed] text-white font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmitting && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>}
                  Salvar no Banco
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR PRODUTO */}
      {isEditProductModalOpen && productToEdit && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-[#eaedff] flex items-center justify-between bg-[#f8f9fa]">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#7c3aed]">edit</span>
                <h3 className="font-bold text-base text-[#131b2e]">Editar Produto</h3>
              </div>
              <button
                onClick={() => setIsEditProductModalOpen(false)}
                className="text-[#7b7487] hover:text-[#131b2e] p-1"
                type="button"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            <form onSubmit={handleUpdateProduct} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#131b2e] mb-1">Nome do Produto *</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Código SKU</label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] uppercase font-mono focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Categoria</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  >
                    <option value="Insumos Clínicos">Insumos Clínicos</option>
                    <option value="Home Care">Home Care</option>
                    <option value="Pomadas & Ceras">Pomadas & Ceras</option>
                    <option value="Tratamentos">Tratamentos</option>
                    <option value="Acessórios">Acessórios</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Custo de Compra (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] font-bold focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Preço de Venda (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formSale}
                    onChange={(e) => setFormSale(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] font-bold focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Qtd Atual</label>
                  <input
                    type="number"
                    min="0"
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Estoque Mín.</label>
                  <input
                    type="number"
                    min="0"
                    value={formMinStock}
                    onChange={(e) => setFormMinStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Unidade</label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  >
                    <option value="un">un</option>
                    <option value="kit">kit</option>
                    <option value="ml">ml</option>
                    <option value="g">g</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#131b2e] mb-1">Fornecedor</label>
                <input
                  type="text"
                  value={formSupplier}
                  onChange={(e) => setFormSupplier(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsEditProductModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-[#eaedff] font-semibold text-[#7b7487] hover:bg-[#f8f9fa]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#7c3aed] text-white font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmitting && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>}
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EXCLUIR PRODUTO */}
      {isDeleteModalOpen && productToDelete && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 text-center">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
                <span className="material-symbols-outlined text-2xl">delete_forever</span>
              </div>
              <h3 className="font-bold text-base text-[#131b2e]">Excluir Produto?</h3>
              <p className="text-xs text-[#7b7487] mt-2">
                Tem certeza que deseja excluir <b>{productToDelete.name}</b>? Esta ação removerá o registro do banco de dados.
              </p>
            </div>

            <div className="p-4 bg-[#f8f9fa] border-t border-[#eaedff] flex items-center justify-end gap-2">
              <button
                onClick={() => setIsDeleteModalOpen(false)}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl border border-[#eaedff] font-semibold text-xs text-[#7b7487] hover:bg-white"
                type="button"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition-colors shadow-sm flex items-center gap-1.5"
                type="button"
              >
                {isSubmitting && <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>}
                Sim, Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MOVIMENTAR ESTOQUE */}
      {isMovementModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-[#eaedff] flex items-center justify-between bg-[#f8f9fa]">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#7c3aed]">swap_vert</span>
                <h3 className="font-bold text-base text-[#131b2e]">Movimentação de Estoque</h3>
              </div>
              <button
                onClick={() => setIsMovementModalOpen(false)}
                className="text-[#7b7487] hover:text-[#131b2e] p-1"
                type="button"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveMovement} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#131b2e] mb-1">Selecionar Produto *</label>
                <select
                  value={selectedProductForMov?.id || ''}
                  onChange={(e) => {
                    const found = products.find((p) => p.id === e.target.value);
                    if (found) setSelectedProductForMov(found);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] font-semibold focus:outline-none focus:border-[#7c3aed]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Atual: {p.stockQuantity} {p.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#131b2e] mb-1">Tipo da Movimentação *</label>
                <select
                  value={movType}
                  onChange={(e) => setMovType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] font-bold focus:outline-none focus:border-[#7c3aed]"
                >
                  <option value="ENTRADA">Entrada (Compra / Reposição)</option>
                  <option value="SAIDA_USO_INTERNO">Saída (Uso em Procedimento / Atendimento)</option>
                  <option value="SAIDA_VENDA">Saída (Venda Direta no Balcão)</option>
                  <option value="AJUSTE_BALANCO">Ajuste de Balanço / Inventário</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Quantidade *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={movQty}
                    onChange={(e) => setMovQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] font-black text-sm focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#131b2e] mb-1">Operador / Responsável</label>
                  <select
                    value={movOperator}
                    onChange={(e) => setMovOperator(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                  >
                    {professionals.length > 0 ? (
                      professionals.map((pr) => (
                        <option key={pr.id} value={pr.name}>
                          {pr.name} ({pr.role})
                        </option>
                      ))
                    ) : (
                      <option value="Operador Geral">Operador Geral</option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#131b2e] mb-1">Motivo / Descrição</label>
                <input
                  type="text"
                  placeholder="Ex: NF-e de reposição, atendimento avulso, quebra..."
                  value={movReason}
                  onChange={(e) => setMovReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsMovementModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-[#eaedff] font-semibold text-[#7b7487] hover:bg-[#f8f9fa]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#7c3aed] text-white font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmitting && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>}
                  Confirmar Movimentação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
