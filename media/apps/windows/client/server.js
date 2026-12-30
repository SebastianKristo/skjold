const input = document.querySelector('input')
const button = document.querySelector('button')
const error = document.querySelector('output')
window.media.saved().then(saved => { if (!input.value) input.value = saved })
document.querySelector('form').onsubmit = async event => {
  event.preventDefault()
  button.disabled = true
  button.textContent = 'Kobler til …'
  error.textContent = await window.media.connect(input.value) || ''
  button.disabled = false
  button.textContent = 'Koble til'
}
