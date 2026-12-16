import './style.css'

// sticky nav shadow + mobile menu
const nav = document.getElementById('nav')
const toggle = document.getElementById('menu-toggle')
const links = document.getElementById('nav-links')
addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 8), { passive: true })
toggle?.addEventListener('click', () => links.classList.toggle('open'))
links?.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => links.classList.remove('open')))

// reveal on scroll
const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }),
  { threshold: 0.12 }
)
document.querySelectorAll('.reveal').forEach((el) => io.observe(el))

// active nav link
const sections = [...document.querySelectorAll('main section[id]')]
const spy = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (e.isIntersecting) links.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id))
  }),
  { rootMargin: '-45% 0px -50% 0px' }
)
sections.forEach((s) => spy.observe(s))
