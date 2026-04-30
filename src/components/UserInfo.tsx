import Card from "./Card";
import styles from "./UserInfo.module.scss";

interface UserInfoProps {
  name?: string;
  userAccount?: string;
  userRole?: string;
  scopes?: string[];
}

const UserInfo = ({
  name,
  userAccount,
  userRole,
  scopes = [],
}: UserInfoProps) => {
  return (
    <Card>
      <h3 className={styles.title}>User Information</h3>
      <div className={styles.userDetails}>
        {name && (
          <div>
            <strong>Name:</strong>
            <span>{name}</span>
          </div>
        )}

        {userAccount && (
          <div>
            <strong>User Account:</strong>
            <span>{userAccount}</span>
          </div>
        )}

        {userRole && (
          <div>
            <strong>User Role:</strong>
            <span>{userRole}</span>
          </div>
        )}

        {scopes.length > 0 && (
          <div>
            <strong>EasyAML Scopes:</strong>
            <div className={styles.scopesList}>
              {scopes.map((scope) => (
                <span key={scope}>{scope}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
};

export default UserInfo;
