const userProfileHeader = document.getElementById("user-profile");
if (userProfileHeader) userProfileHeader.innerText = user.email;

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebar-overlay').classList.toggle('active');
}