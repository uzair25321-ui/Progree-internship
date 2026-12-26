const menuToggle = document.querySelector(".menu-toggle");
const navLinks = document.querySelector(".nav-links");
const navItems = [...document.querySelectorAll(".nav-links a")];

function setMenu(open) {
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
  menuToggle.classList.toggle("active", open);
  navLinks.classList.toggle("open", open);
  document.body.style.overflow = open ? "hidden" : "";
}

menuToggle.addEventListener("click", () => {
  setMenu(menuToggle.getAttribute("aria-expanded") !== "true");
});

navItems.forEach((link) => link.addEventListener("click", () => setMenu(false)));

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    menuToggle.focus();
  }
});

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add("visible");
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll(".reveal").forEach((element) => revealObserver.observe(element));

const sections = [...document.querySelectorAll("main section[id]")];
const activeObserver = new IntersectionObserver((entries) => {
  const visible = entries
    .filter((entry) => entry.isIntersecting)
    .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

  if (!visible) return;
  navItems.forEach((link) => {
    link.classList.toggle("active", link.getAttribute("href") === `#${visible.target.id}`);
  });
}, { rootMargin: "-25% 0px -55%", threshold: [0.05, 0.25, 0.5] });

sections.forEach((section) => activeObserver.observe(section));

document.getElementById("year").textContent = new Date().getFullYear();

const form = document.getElementById("contact-form");
const status = document.getElementById("form-status");

function validateField(field) {
  const error = document.getElementById(`${field.id}-error`);
  let message = "";

  if (!field.value.trim()) {
    message = "This field is required.";
  } else if (field.type === "email" && !field.validity.valid) {
    message = "Enter a valid email address.";
  } else if (field.id === "name" && field.value.trim().length < 2) {
    message = "Name must be at least 2 characters.";
  } else if (field.id === "message" && field.value.trim().length < 10) {
    message = "Message must be at least 10 characters.";
  }

  field.classList.toggle("invalid", Boolean(message));
  field.setAttribute("aria-invalid", String(Boolean(message)));
  if (message) field.setAttribute("aria-describedby", error.id);
  else field.removeAttribute("aria-describedby");
  error.textContent = message;
  return !message;
}

["name", "email", "message"].forEach((id) => {
  const field = document.getElementById(id);
  field.addEventListener("blur", () => validateField(field));
  field.addEventListener("input", () => {
    if (field.classList.contains("invalid")) validateField(field);
  });
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = ["name", "email", "message"].map((id) => document.getElementById(id));
  const valid = fields.map(validateField).every(Boolean);

  if (!valid) {
    status.textContent = "Please correct the highlighted fields.";
    fields.find((field) => field.classList.contains("invalid"))?.focus();
    return;
  }

  const name = document.getElementById("name").value.trim();
  const email = document.getElementById("email").value.trim();
  const messageText = document.getElementById("message").value.trim();
  const subject = encodeURIComponent(`Portfolio enquiry from ${name}`);
  const body = encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\n${messageText}`);

  status.textContent = "Opening your email app...";
  window.location.href = `mailto:dummy@example.com?subject=${subject}&body=${body}`;
});
