// Publications page: counting stats, search + filter chips, jump-to-year bar.
(function () {
	'use strict';

	var root = document.querySelector('.pubs');
	var data = window.PUBLICATIONS;
	if (!root) return;
	if (!data || !data.papers) {
		document.getElementById('pub-list').innerHTML =
			'<p>The publication list could not be loaded. See <a href="https://pubmed.ncbi.nlm.nih.gov/?term=Fu%2C+EL">PubMed</a>.</p>';
		return;
	}

	/* ---------- Draw the page from data/publications.js ---------- */

	var el = function (tag, attrs, children) {
		var node = document.createElement(tag);
		Object.keys(attrs || {}).forEach(function (key) {
			if (key === 'text') node.textContent = attrs[key];
			else if (key === 'className') node.className = attrs[key];
			else node.setAttribute(key, attrs[key]);
		});
		(children || []).forEach(function (child) {
			node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
		});
		return node;
	};

	var statList = document.getElementById('pub-stats');
	data.stats.forEach(function (stat) {
		statList.appendChild(el('li', { className: 'pub-stat' }, [
			el('span', { className: 'pub-stat__num', 'data-count': stat.value, text: Number(stat.value).toLocaleString('en-US') }),
			el('span', { className: 'pub-stat__label', text: stat.label })
		]));
	});

	var fillSelect = function (select, items, value, label) {
		items.forEach(function (item) {
			// data-label keeps the name; the count is updated as filters change (updateMenuCounts)
			select.appendChild(el('option', { value: value(item), 'data-label': label(item), text: label(item) + ' (' + item.count + ')' }));
		});
	};
	fillSelect(document.getElementById('pub-journal'), data.journals,
		function (j) { return j.name; }, function (j) { return j.name; });
	fillSelect(document.getElementById('pub-topic'), data.topics,
		function (t) { return t.id; }, function (t) { return t.label; });

	var groups = [];
	data.papers.forEach(function (paper) {
		var last = groups[groups.length - 1];
		if (last && last.year === paper.year) last.papers.push(paper);
		else groups.push({ year: paper.year, papers: [paper] });
	});

	var MAX_AUTHORS = 6;  // list everyone up to this many authors
	var SHOW_AUTHORS = 3; // otherwise show this many, then "et al."
	var plural = function (n) { return n + (n === 1 ? ' paper' : ' papers'); };
	var jump = document.getElementById('pub-jump');
	var list = document.getElementById('pub-list');
	var fragment = document.createDocumentFragment();

	groups.forEach(function (group) {
		jump.appendChild(el('a', { href: '#year-' + group.year, 'data-year': group.year, text: group.year }));

		var tbody = el('tbody');
		group.papers.forEach(function (p) {
			// Up to 6 authors: list all. More: first 3 + "et al.", which expands to the full list.
			var authors = el('td', { className: 'pub__authors' });
			var shortList = p.authors.length > MAX_AUTHORS;
			var rest = shortList ? el('span', { className: 'pub-authors-rest', hidden: '' }) : null;
			p.authors.forEach(function (name, i) {
				var target = shortList && i >= SHOW_AUTHORS ? rest : authors;
				if (i) target.appendChild(document.createTextNode(', '));
				target.appendChild(name === data.me ? el('b', { text: name }) : document.createTextNode(name));
			});
			if (shortList) {
				authors.appendChild(rest);
				authors.appendChild(document.createTextNode(' '));
				authors.appendChild(el('button', {
					type: 'button', className: 'pub-etal', 'aria-expanded': 'false',
					title: 'Show all ' + p.authors.length + ' authors', text: 'et al.'
				}));
			}
			// Label so senior (last) authorship is visible even when the list is shortened
			if (p.isLast) authors.appendChild(el('span', { className: 'pub-tag', text: 'Senior author' }));

			var row = el('tr', { className: 'pub' }, [
				el('td', { className: 'pub__title' }, [p.title]),
				el('td', { className: 'pub__journal' }, [el('i', { title: p.journalFull, text: p.journal })]),
				authors,
				el('td', { className: 'pub__pmid' }, [
					el('a', { href: 'https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/', target: '_blank', rel: 'noopener', text: p.pmid })
				])
			]);
			row.dataset.first = p.isFirst ? '1' : '0';
			row.dataset.last = p.isLast ? '1' : '0';
			row.dataset.journal = p.journal;
			row.dataset.topics = p.topics.join(' ');
			row.dataset.search = [p.title, p.journal, p.journalFull, p.authors.join(' '), p.pmid].join(' ').toLowerCase();
			tbody.appendChild(row);
		});

		var colgroup = el('colgroup', {}, ['c-title', 'c-journal', 'c-authors', 'c-pmid'].map(function (c) {
			return el('col', { className: c });
		}));
		var thead = el('thead', { className: 'visually-hidden' }, [el('tr', {}, ['Title', 'Journal', 'Authors', 'PMID'].map(function (h) {
			return el('th', { scope: 'col', text: h });
		}))]);

		var section = el('section', { className: 'pub-year', id: 'year-' + group.year, 'data-year': group.year }, [
			el('h3', { className: 'pub-year__head' }, [group.year + ' ', el('span', { className: 'pub-year__count', text: plural(group.papers.length) })]),
			el('table', { className: 'pub-table' }, [colgroup, thead, tbody])
		]);
		fragment.appendChild(section);
	});
	list.appendChild(fragment);

	var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	/* ---------- Stat strip: count up when it scrolls into view ---------- */

	var counters = root.querySelectorAll('.pub-stat__num[data-count]');
	var format = function (n) { return Math.round(n).toLocaleString('en-US'); };

	var countUp = function (el) {
		var target = Number(el.getAttribute('data-count'));
		if (!isFinite(target) || reduceMotion) return;
		var duration = 1200;
		var start = null;
		var step = function (now) {
			if (start === null) start = now;
			var t = Math.min((now - start) / duration, 1);
			var eased = 1 - Math.pow(1 - t, 3);
			el.textContent = format(target * eased);
			if (t < 1) window.requestAnimationFrame(step);
		};
		el.textContent = format(0);
		window.requestAnimationFrame(step);
	};

	if ('IntersectionObserver' in window && !reduceMotion) {
		var statObserver = new IntersectionObserver(function (entries) {
			entries.forEach(function (entry) {
				if (entry.isIntersecting) {
					countUp(entry.target);
					statObserver.unobserve(entry.target);
				}
			});
		}, { threshold: 0.6 });
		counters.forEach(function (el) { statObserver.observe(el); });
	}

	/* ---------- Search and filters ---------- */

	var search = document.getElementById('pub-search');
	var journalSelect = document.getElementById('pub-journal');
	var topicSelect = document.getElementById('pub-topic');
	var clearButton = document.getElementById('pub-clear');
	var countLabel = document.getElementById('pub-count');
	var emptyLabel = document.getElementById('pub-empty');
	var toggles = root.querySelectorAll('.pub-chip[data-filter]');
	var years = root.querySelectorAll('.pub-year');
	var rows = root.querySelectorAll('tr.pub');
	var jumpLinks = root.querySelectorAll('.pub-jump a');
	var total = rows.length;

	var isPressed = function (name) {
		var chip = root.querySelector('.pub-chip[data-filter="' + name + '"]');
		return chip && chip.getAttribute('aria-pressed') === 'true';
	};

	// Rebuild a menu with the counts under the other active filters: options with no
	// matching papers are left out (except the selected one), and with sortByCount the
	// rest are ordered from most to fewest papers. The original order breaks ties.
	var menuOptions = new Map();
	var updateMenuCounts = function (select, counts, sortByCount) {
		if (!menuOptions.has(select)) {
			menuOptions.set(select, Array.prototype.filter.call(select.options, function (o) { return o.value; }));
		}
		var all = menuOptions.get(select);
		var selected = select.value;
		var keep = all.filter(function (option) {
			return (counts[option.value] || 0) > 0 || option.value === selected;
		});
		if (sortByCount) {
			keep.sort(function (a, b) {
				return (counts[b.value] || 0) - (counts[a.value] || 0) || all.indexOf(a) - all.indexOf(b);
			});
		}
		all.forEach(function (option) {
			option.textContent = option.getAttribute('data-label') + ' (' + (counts[option.value] || 0) + ')';
			if (option.parentNode) option.parentNode.removeChild(option);
		});
		keep.forEach(function (option) { select.appendChild(option); });
		select.value = selected;
	};

	var applyFilters = function () {
		var terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
		var first = isPressed('first');
		var last = isPressed('last');
		var journal = journalSelect.value;
		var topic = topicSelect.value;
		var shown = 0;
		var journalCounts = {};
		var topicCounts = {};

		rows.forEach(function (row) {
			var d = row.dataset;
			var topics = d.topics.split(' ');
			var okAuthor = (!first && !last) || (first && d.first === '1') || (last && d.last === '1'); // OR when both are on
			var okJournal = !journal || d.journal === journal;
			var okTopic = !topic || topics.indexOf(topic) !== -1;
			var okSearch = terms.every(function (term) { return d.search.indexOf(term) !== -1; });

			// Menu counts reflect all other active filters, so e.g. with "First author" on,
			// the Journal menu counts only first-author papers in each journal.
			if (okAuthor && okTopic && okSearch) journalCounts[d.journal] = (journalCounts[d.journal] || 0) + 1;
			if (okAuthor && okJournal && okSearch) topics.forEach(function (t) { topicCounts[t] = (topicCounts[t] || 0) + 1; });

			var match = okAuthor && okJournal && okTopic && okSearch;
			row.hidden = !match;
			if (match) shown++;
		});

		updateMenuCounts(journalSelect, journalCounts, true);
		updateMenuCounts(topicSelect, topicCounts, false); // research lines keep their order

		years.forEach(function (section) {
			var visible = section.querySelectorAll('tr.pub:not([hidden])').length;
			section.hidden = visible === 0;
			var count = section.querySelector('.pub-year__count');
			if (count) count.textContent = visible + (visible === 1 ? ' paper' : ' papers');
			var link = root.querySelector('.pub-jump a[data-year="' + section.dataset.year + '"]');
			if (link) {
				link.classList.toggle('is-empty', visible === 0);
				if (visible === 0) link.setAttribute('aria-disabled', 'true');
				else link.removeAttribute('aria-disabled');
			}
		});

		var filtered = terms.length || first || last || journal || topic;
		// Only show the count while a search or filter is active
		countLabel.textContent = filtered ? 'Showing ' + shown + ' of ' + total + ' papers' : '';
		countLabel.hidden = !filtered;
		emptyLabel.hidden = shown !== 0;
		clearButton.hidden = !filtered;
		journalSelect.parentNode.classList.toggle('is-active', !!journal);
		topicSelect.parentNode.classList.toggle('is-active', !!topic);
		updateCurrentYear();
	};

	// "et al." expands to all authors; clicking again collapses
	list.addEventListener('click', function (event) {
		var button = event.target.closest('.pub-etal');
		if (!button) return;
		var expand = button.getAttribute('aria-expanded') !== 'true';
		button.parentNode.querySelector('.pub-authors-rest').hidden = !expand;
		button.setAttribute('aria-expanded', expand ? 'true' : 'false');
		button.textContent = expand ? 'show less' : 'et al.';
	});

	toggles.forEach(function (chip) {
		chip.addEventListener('click', function () {
			chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
			applyFilters();
		});
	});

	var debounce;
	search.addEventListener('input', function () {
		window.clearTimeout(debounce);
		debounce = window.setTimeout(applyFilters, 120);
	});
	journalSelect.addEventListener('change', applyFilters);
	topicSelect.addEventListener('change', applyFilters);

	clearButton.addEventListener('click', function () {
		search.value = '';
		journalSelect.value = '';
		topicSelect.value = '';
		toggles.forEach(function (chip) { chip.setAttribute('aria-pressed', 'false'); });
		applyFilters();
		search.focus();
	});

	/* ---------- Sticky offsets and current year in the jump bar ---------- */

	var jumpBar = document.getElementById('pub-jump');

	var setBarHeight = function () {
		root.style.setProperty('--pub-bar-h', jumpBar.offsetHeight + 'px');
	};

	var stickyTop = function () {
		return jumpBar.getBoundingClientRect().bottom;
	};

	var currentYear = null;
	var updateCurrentYear = function () {
		var limit = stickyTop() + 4;
		var current = null;
		years.forEach(function (section) {
			if (!section.hidden && section.getBoundingClientRect().top <= limit) current = section.dataset.year;
		});
		if (current === currentYear) return;
		currentYear = current;
		jumpLinks.forEach(function (link) {
			var active = link.dataset.year === current;
			link.classList.toggle('is-current', active);
			if (active) {
				link.setAttribute('aria-current', 'true');
				// keep the active year visible when the bar scrolls sideways (phones)
				var bar = jumpBar.getBoundingClientRect();
				var box = link.getBoundingClientRect();
				if (box.left < bar.left || box.right > bar.right) {
					jumpBar.scrollLeft += box.left - bar.left - 16;
				}
			} else {
				link.removeAttribute('aria-current');
			}
		});
	};

	var ticking = false;
	window.addEventListener('scroll', function () {
		if (ticking) return;
		ticking = true;
		window.requestAnimationFrame(function () {
			ticking = false;
			updateCurrentYear();
		});
	}, { passive: true });

	window.addEventListener('resize', function () {
		setBarHeight();
		updateCurrentYear();
	});

	setBarHeight();
	applyFilters();
})();
