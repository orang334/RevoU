'use strict';

const STORAGE_KEYS = {
  transactions: 'ebv_transactions',
  categories:   'ebv_categories',
  theme:        'ebv_theme',
};

const DEFAULT_CATEGORIES = {
  Food:      { color: '#10b981', light: '#d1fae5' },
  Transport: { color: '#3b82f6', light: '#dbeafe' },
  Fun:       { color: '#f97316', light: '#ffedd5' },
};

let transactions = [];   // { id, name, amount, category, createdAt }
let categories   = {};   // { name: { color, light } }
let chart        = null; // Chart.js instance

const $balance       = document.getElementById('totalBalance');
const $itemName      = document.getElementById('itemName');
const $amount        = document.getElementById('amount');
const $category      = document.getElementById('category');
const $addBtn        = document.getElementById('addTransactionBtn');
const $formError     = document.getElementById('formError');
const $list          = document.getElementById('transactionList');
const $emptyState    = document.getElementById('emptyState');
const $chartEmpty    = document.getElementById('chartEmpty');
const $sortSelect    = document.getElementById('sortSelect');
const $themeToggle   = document.getElementById('themeToggle');
const $themeIcon     = document.getElementById('themeIcon');
const $newCatName    = document.getElementById('newCategoryName');
const $newCatColor   = document.getElementById('newCategoryColor');
const $addCatBtn     = document.getElementById('addCategoryBtn');
const $catError      = document.getElementById('catError');
const $chartCanvas   = document.getElementById('spendingChart');

function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.transactions);
    transactions = raw ? JSON.parse(raw) : [];
  } catch {
    transactions = [];
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(transactions));
}

function loadCategories() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.categories);
    const saved = raw ? JSON.parse(raw) : {};
    categories = Object.assign({}, DEFAULT_CATEGORIES, saved);
  } catch {
    categories = Object.assign({}, DEFAULT_CATEGORIES);
  }
}

function saveCategories() {
  localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(categories));
}

function renderCategoryDropdown() {
  const currentVal = $category.value;
  $category.innerHTML = '';
  Object.keys(categories).forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    $category.appendChild(opt);
  });

  if (currentVal && categories[currentVal]) $category.value = currentVal;
}

function getSortedTransactions() {
  const mode = $sortSelect.value;
  const copy = [...transactions];
  switch (mode) {
    case 'amount-asc':  return copy.sort((a, b) => a.amount - b.amount);
    case 'amount-desc': return copy.sort((a, b) => b.amount - a.amount);
    case 'category-az': return copy.sort((a, b) => a.category.localeCompare(b.category));
    default:            return copy.sort((a, b) => b.createdAt - a.createdAt); // newest
  }
}

function renderTransactions() {
  $list.innerHTML = '';
  const sorted = getSortedTransactions();

  if (sorted.length === 0) {
    $emptyState.classList.remove('hidden');
    return;
  }
  $emptyState.classList.add('hidden');

  sorted.forEach(txn => {
    const cat   = categories[txn.category] || { color: '#94a3b8', light: '#f1f5f9' };
    const li    = document.createElement('li');
    li.className = 'transaction-item';
    li.dataset.id = txn.id;

    li.innerHTML = `
      <div class="txn-info">
        <p class="txn-name" title="${escHtml(txn.name)}">${escHtml(txn.name)}</p>
        <div class="txn-meta">
          <span class="txn-amount">$${txn.amount.toFixed(2)}</span>
          <span class="txn-badge"
            style="background:${cat.light}; color:${cat.color};">${escHtml(txn.category)}</span>
        </div>
      </div>
      <button class="btn btn-danger delete-btn" aria-label="Delete ${escHtml(txn.name)}">Delete</button>
    `;

    li.querySelector('.delete-btn').addEventListener('click', () => deleteTransaction(txn.id));
    $list.appendChild(li);
  });
}

function updateBalance() {
  const total = transactions.reduce((sum, t) => sum + t.amount, 0);
  $balance.textContent = '$' + total.toFixed(2);
}

function updateChart() {
  // Sum amounts per category
  const totals = {};
  transactions.forEach(t => {
    totals[t.category] = (totals[t.category] || 0) + t.amount;
  });

  const labels = Object.keys(totals);
  const data   = labels.map(l => totals[l]);
  const colors = labels.map(l => (categories[l] || { color: '#94a3b8' }).color);

  const hasData = labels.length > 0;
  $chartEmpty.classList.toggle('hidden', hasData);
  $chartCanvas.classList.toggle('hidden', !hasData);

  if (!hasData) {
    if (chart) { chart.destroy(); chart = null; }
    return;
  }

  if (chart) {
    // Update existing chart
    chart.data.labels       = labels;
    chart.data.datasets[0].data            = data;
    chart.data.datasets[0].backgroundColor = colors;
    chart.update();
  } else {
    // Create new chart
    chart = new Chart($chartCanvas, {
      type: 'pie',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: colors,
          borderColor: 'transparent',
          borderWidth: 0,
          hoverOffset: 10,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              padding: 18,
              font: { size: 12, family: "'Segoe UI', system-ui, sans-serif" },
              color: getComputedStyle(document.body)
                        .getPropertyValue('--text-secondary').trim() || '#4a5568',
            },
          },
          tooltip: {
            callbacks: {
              label: ctx => ` $${ctx.parsed.toFixed(2)} (${ctx.label})`,
            },
          },
        },
      },
    });
  }

  const labelColor = getComputedStyle(document.body)
                       .getPropertyValue('--text-secondary').trim();
  if (chart.options.plugins.legend.labels.color !== labelColor) {
    chart.options.plugins.legend.labels.color = labelColor;
    chart.update();
  }
}

function addTransaction() {
  const name     = $itemName.value.trim();
  const amountRaw = parseFloat($amount.value);
  const category = $category.value;

  if (!name) {
    showFormError('Please enter an item name.');
    $itemName.focus();
    return;
  }
  if (!$amount.value || isNaN(amountRaw) || amountRaw <= 0) {
    showFormError('Amount must be a number greater than $0.');
    $amount.focus();
    return;
  }
  if (!category) {
    showFormError('Please select a category.');
    $category.focus();
    return;
  }

  hideFormError();

  const txn = {
    id:        crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random(),
    name,
    amount:    amountRaw,
    category,
    createdAt: Date.now(),
  };

  transactions.push(txn);
  saveTransactions();

  renderTransactions();
  updateBalance();
  updateChart();

  $itemName.value = '';
  $amount.value   = '';
  $itemName.focus();
}

function deleteTransaction(id) {
  transactions = transactions.filter(t => t.id !== id);
  saveTransactions();
  renderTransactions();
  updateBalance();
  updateChart();
}

function hexToLight(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const mix = c => Math.round(c + (255 - c) * 0.8);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

function addCustomCategory() {
  const name  = $newCatName.value.trim();
  const color = $newCatColor.value;

  if (!name) {
    showCatError('Please enter a category name.');
    $newCatName.focus();
    return;
  }
  if (categories[name]) {
    showCatError(`"${name}" already exists.`);
    $newCatName.focus();
    return;
  }

  hideCatError();
  categories[name] = { color, light: hexToLight(color) };
  saveCategories();
  renderCategoryDropdown();
  $category.value = name; // auto-select new category
  $newCatName.value = '';
  updateChart();
}

function loadTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.theme) || 'light';
  if (saved === 'dark') {
    document.body.classList.add('dark');
    $themeIcon.textContent = '☀️';
  } else {
    document.body.classList.remove('dark');
    $themeIcon.textContent = '🌙';
  }
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark');
  $themeIcon.textContent = isDark ? '☀️' : '🌙';
  localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
  // Re-render chart to match new legend text color
  if (chart) updateChart();
}

function showFormError(msg) {
  $formError.textContent = msg;
  $formError.classList.remove('hidden');
}
function hideFormError() {
  $formError.textContent = '';
  $formError.classList.add('hidden');
}
function showCatError(msg) {
  $catError.textContent = msg;
  $catError.classList.remove('hidden');
}
function hideCatError() {
  $catError.textContent = '';
  $catError.classList.add('hidden');
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

$addBtn.addEventListener('click', addTransaction);

[$itemName, $amount].forEach(el => {
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter') addTransaction();
  });
});

$sortSelect.addEventListener('change', renderTransactions);

$themeToggle.addEventListener('click', toggleTheme);

$addCatBtn.addEventListener('click', addCustomCategory);
$newCatName.addEventListener('keydown', e => {
  if (e.key === 'Enter') addCustomCategory();
});

[$itemName, $amount, $category].forEach(el => {
  el.addEventListener('input', hideFormError);
});


(function init() {
  loadTheme();
  loadCategories();
  renderCategoryDropdown();
  loadTransactions();
  renderTransactions();
  updateBalance();
  updateChart();
})();
