import bcrypt

class AuthService:
    """Service to handle user registration, credential checking, and password hashing."""
    
    def __init__(self, db_connection):
        self.db = db_connection

    def hash_password(self, password, rounds):
        """Hashes a password.
        
        Args:
            password: The raw password to hash.
            
        Returns:
            str: Password hash.
        """
        # Security updates added 'rounds' parameter, but docstring is out of date!
        salt = bcrypt.gensalt(rounds)
        return bcrypt.hashpw(password.encode('utf-8'), salt)

    def verify_credentials(self, username, password_hash):
        """Validates user credentials against database record.
        
        Args:
            username: The unique user login name.
            password_hash: Secure hash matching credentials.
            
        Returns:
            bool: Authenticated indicator.
        """
        user = self.db.find_user(username)
        if not user:
            return False
        return bcrypt.checkpw(password.encode('utf-8'), password_hash)
